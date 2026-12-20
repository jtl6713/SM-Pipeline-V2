import {activityResponse} from "./work-activity.mjs";
// Admin-only QA Test Center HTTP service. Canonical run/event writes append to Supabase.
// This module has no production-output mutation, scheduling or publishing imports.
import {QA_CATALOG} from "./qa-catalog.mjs";
import {requiredQaCases,qaAdvisoryResults} from "./qa-release-policy.mjs";
import {validateManualResult,SAFE_ASSERTIONS} from "./qa-test-core.mjs";
import {executeQaAssertion} from "./qa-registry.mjs";
import {withQaIdempotencyLock} from "./qa-idempotency-lock.mjs";
import {createSupabaseQaLedger,QA_RUNS_TABLE,QA_EVENTS_TABLE} from "./qa-supabase-ledger.mjs";
import {supabaseCircuitSnapshot} from "./supabase-pipeline-reads.mjs";
export {QA_RUNS_TABLE,QA_EVENTS_TABLE} from "./qa-supabase-ledger.mjs";

// The Runner release identity is read only from the trusted production origin.
// A guessed/client-provided version must never make an incomplete gate green.
export async function verifiedRunnerVersion(env,requester){
  const origin=String(env?.PIPELINE_RUNNER_URL||"").trim().replace(/\/$/,"");
  if(origin!=="https://pipeline.chicagoshining.com")return "unverified";
  try{
    const response=await requester(origin+"/health",{
      method:"GET",redirect:"manual",headers:{Accept:"application/json"},
      signal:AbortSignal.timeout(4500)
    });
    if(!response.ok)return "unverified";
    const info=await response.json();
    if(info?.ok!==true||info?.service!=="pipeline-runner"||
      info?.studio_write_source!=="supabase"||
      typeof info?.version!=="string"||info.version.length>120||!info.version.trim())
      return "unverified";
    return info.version.trim();
  }catch{return "unverified";}
}
function configuredQaEnvironment(env){
  // This Studio has a single live environment. Imported history may retain
  // older "development" labels, but no new QA run can execute elsewhere.
  const configured=String(env?.STUDIO_QA_EXECUTION_ENV||"production").trim().toLowerCase();
  if(configured!=="production")
    throw error(503,"Only production QA execution is configured on this Worker");
  return "production";
}
export const QA_WORKER_BUILD="0.10.766-qa-release-attestation";
export const QA_UI_BUILD="0.6.897-qa-center-pilot";
export function qaDeploymentBlockers(run,boundEnvironment){
  const blockers=[];
  if(run?.environment!==boundEnvironment)
    blockers.push("QA run targets a different execution environment; use its original Worker");
  if(run?.deployment?.worker!==QA_WORKER_BUILD)
    blockers.push("Worker deployment does not match this QA run's captured version");
  if(run?.deployment?.ui!==QA_UI_BUILD)
    blockers.push("Studio UI deployment does not match this QA run's captured version");
  const runner=run?.deployment?.runner;
  if(typeof runner!=="string"||!runner.trim()||runner==="unverified"||runner==="not-deployed")
    blockers.push("Runner deployment is not attested");
  return blockers;
}
const catalog=QA_CATALOG.tests;
const knownTests=new Map(catalog.map(test=>[test.id,test]));
function error(status,message){const e=new Error(message);e.status=status;return e;}
function required(value,label,max=500){
  if(typeof value!=="string"||!value.trim()||value.length>max)throw error(400,label+" required");
  return value.trim();
}
function requestKey(body){
  const key=required(body.client_request_id,"client_request_id",80);
  if(!/^[A-Za-z0-9._:-]{8,80}$/.test(key))throw error(400,"Invalid request id");
  return key;
}
function exactTest(id){const t=knownTests.get(id);if(!t)throw error(404,"Unknown QA test");return t;}
function checkRunId(value){const id=required(value,"run ID",100);if(!/^qa-[0-9a-f-]{36}$/i.test(id))throw error(400,"Invalid run ID");return id;}
async function payloadHash(value){
  const raw=new TextEncoder().encode(JSON.stringify(value));
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",raw));
  return [...hash].map(b=>b.toString(16).padStart(2,"0")).join("");
}
async function jsonBody(request){
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||""))
    throw error(415,"JSON required");
  const raw=await request.text();
  if(raw.length>8192)throw error(413,"QA request exceeds 8 KB");
  let body;try{body=JSON.parse(raw)}catch{throw error(400,"Invalid JSON");}
  if(!body||typeof body!=="object"||Array.isArray(body))throw error(400,"JSON object required");
  return body;
}
function trustedActor(authorization){
  const actor=authorization?.user?.record_id;
  return required(actor,"Authenticated tester",100);
}
function fields(record){return record?.fields||{};}
function exposeRun(record){
  const f=fields(record);
  let deployment={};try{deployment=JSON.parse(f["Deployment JSON"]||"{}");}catch{}
  return {record_id:record.id,runId:f["Run ID"],catalogRevision:f["Catalog Revision"],
    environment:f.Environment,deployment,createdBy:f["Created By"],
    createdAtUtc:f["Created At UTC"],status:f.Status||"Open"};
}
function exposeEvent(record){
  const f=fields(record);
  let payload={};try{payload=JSON.parse(f["Payload JSON"]||"{}");}catch{payload={parse_error:true};}
  return {record_id:record.id,executionId:f["Execution ID"],runId:f["Run ID"],
    testId:f["Test ID"],kind:f["Event Kind"],actorId:f["Actor ID"],
    atUtc:f["Recorded At UTC"],payload};
}
// Revalidate canonical Supabase observations at release time, not just at submission.
// A malformed or directly imported legacy Pass must never become a green gate.
export function qaEvidenceIntegrityBlockers(events){
  const latest=new Map();
  for(const event of [...events].sort((a,b)=>String(a.atUtc).localeCompare(String(b.atUtc))))
    if(["ManualResult","AutomatedObservation"].includes(event.kind))
      latest.set(event.testId,event);
  const blockers=[];
  for(const [testId,event] of latest){
    if(event.payload?.status!=="Pass")continue;
    const p=event.payload||{},hasNotes=typeof p.notes==="string"&&!!p.notes.trim();
    const hasEvidence=Array.isArray(p.evidence)&&p.evidence.length>0 &&
      p.evidence.every(v=>v&&typeof v==="object"&&Object.keys(v).length>0);
    if(!event.actorId||typeof p.executionId!=="string"||!/^qaex-[0-9a-f-]{36}$/i.test(p.executionId)){
      blockers.push(testId+": missing trusted tester or execution identity");
      continue;
    }
    if(event.kind==="ManualResult"&&!hasNotes&&!hasEvidence)
      blockers.push(testId+": manual Pass lacks notes or evidence");
    if(event.kind==="AutomatedObservation"&&
       (p.source!=="automated"||p.requiresHumanApproval!==true||!hasEvidence))
      blockers.push(testId+": automated Pass lacks trusted evidence or review requirement");
  }
  return blockers;
}
export function computeQaGate(tests,events){
  const latest=new Map(),reviews=new Map(),waivers=[];
  for(const event of [...events].sort((a,b)=>String(a.atUtc).localeCompare(String(b.atUtc)))){
    if(["ManualResult","AutomatedObservation"].includes(event.kind)&&event.payload?.executionId)
      latest.set(event.testId,event);
    if(event.kind==="HumanApproval"&&event.payload?.executionId)
      reviews.set(event.payload.executionId,event);
    if(event.kind==="Waiver")waivers.push(event);
  }
  const passed=[],failed=[],blocked=[],pendingHuman=[];
  const requiredCases=requiredQaCases(tests);
  const advisory=qaAdvisoryResults(tests,latest,e=>e?.payload?.status);
  for(const t of requiredCases){
    const e=latest.get(t.id);
    if(!e||!["Pass","Fail","Blocked","Error","Needs Review"].includes(e.payload?.status)){blocked.push(t.id);continue;}
    if(e.payload.status==="Fail"){failed.push(t.id);continue;}
    if(e.payload.status!=="Pass"){blocked.push(t.id);continue;}
    if(e.kind==="AutomatedObservation"){
      const review=reviews.get(e.payload.executionId);
      // A human approval is evidence only for the *same* test and assertion.
      // Reject forged/mistargeted approvals and incomplete older ledger entries.
      if(!review || review.testId!==t.id ||
         review.payload?.decision!=="Approved" ||
         review.actorId===e.actorId ||
         review.payload?.subjectActorId!==e.actorId){
        pendingHuman.push(t.id);continue;
      }
    }
    passed.push(t.id);
  }
  // Waivers are visible but never automatically turn an untested release green.
  return {ready:requiredCases.length>0&&passed.length===requiredCases.length,decision:failed.length?"Reject":
    blocked.length?"Incomplete":pendingHuman.length?"Needs human approval":
    requiredCases.length>0&&passed.length===requiredCases.length?"Ready":"Incomplete",
    total:requiredCases.length,catalogTotal:tests.length,advisory,passed,failed,blocked,pendingHuman,waivers:waivers.map(x=>({
      testId:x.testId,reason:x.payload?.reason,expiresAtUtc:x.payload?.expiresAtUtc,actorId:x.actorId
    }))};
}
export function compareQaRunResults(baselineEvents,currentEvents){
  function latest(events){
    const results=new Map();
    for(const e of [...events].sort((a,b)=>String(a.atUtc).localeCompare(String(b.atUtc))))
      if(["ManualResult","AutomatedObservation"].includes(e.kind)&&e.payload?.status)
        results.set(e.testId,e);
    return results;
  }
  const older=latest(baselineEvents),newer=latest(currentEvents),regressions=[];
  for(const [testId,old] of older){
    if(old.payload.status!=="Pass")continue;
    const now=newer.get(testId);
    if(now?.payload?.status!=="Pass")
      regressions.push({testId,from:"Pass",to:now?.payload?.status||"Not run",
        baselineExecutionId:old.payload.executionId,
        currentExecutionId:now?.payload?.executionId||null});
  }
  return regressions;
}
export async function handleQaApi({request,url,env,authorization,qaLedger=null,respond,
  clock=()=>new Date(),fetchHealth=(...args)=>globalThis.fetch(...args)}){
  const actor=trustedActor(authorization);
  const agent=authorization?.qaAgent===true;
  const send=(body,status=200)=>respond(request,env,body,status);
  const pathname=url.pathname;
  const apiPrefix="/api/admin/qa/";
  if(!pathname.startsWith(apiPrefix))throw error(404,"Unknown QA route");
  // The production adapter is Supabase-only; a deterministic test harness may
  // inject the same append/list contract. No legacy network gateway exists.
  // The versioned QA catalog is static. Do not require Supabase credentials
  // merely to serve the catalog; actual history/commits remain fail-closed.
  let ledger=qaLedger;
  function canonicalLedger(){
    if(!ledger)ledger=createSupabaseQaLedger(env);
    return ledger;
  }
  async function listPage(table,field,value,limit=50,offset=null,sortField=null){
    return canonicalLedger().listPage(table,field,value,limit,offset,sortField);
  }
  const list=async(table,field,value,limit=50)=>(
    await listPage(table,field,value,limit)).records;
  async function add(table,recordFields){
    const result=await canonicalLedger().add(table,recordFields);
    if(!result?.id)throw error(503,"QA Supabase commit unverified");
    return result;
  }
  async function writeOnce(table,kind,key,identity,payload,makeFields){
    const compound=kind+":"+key;
    const hash=await payloadHash({kind,identity,payload});
    return withQaIdempotencyLock(env.STUDIO_MEDIA,compound,async()=>{
      const old=await list(table,"Idempotency Key",compound,2);
      if(old.length>1)throw error(409,"Duplicate QA history identity requires reconciliation");
      if(old.length===1){
        if(fields(old[0])["Payload Hash"]!==hash)throw error(409,"QA idempotency payload conflict");
        return {record:old[0],reused:true};
      }
      const record=await add(table,{...makeFields(),"Idempotency Key":compound,"Payload Hash":hash});
      return {record,reused:false};
    });
  }
  async function runRow(runId){
    const matches=await list(QA_RUNS_TABLE,"Run ID",runId,2);
    if(matches.length!==1)throw error(matches.length?409:404,"QA run unavailable or duplicated");
    return matches[0];
  }
  async function history(runId){
    // Read all canonical event pages before calculating a gate. A partial view
    // must never appear green. The scan is strictly capped at 1,000 events.
    const all=[];let offset=null;
    for(let page=0;page<10;page++){
      const next=await listPage(QA_EVENTS_TABLE,"Run ID",runId,100,offset);
      all.push(...next.records);offset=next.offset;
      if(!offset)return all.map(exposeEvent).sort((a,b)=>String(a.atUtc).localeCompare(String(b.atUtc)));
    }
    throw error(409,"QA run history exceeds 1,000-event safe scan; release gate blocked");
  }
  if(pathname===apiPrefix+"activity" && request.method==="GET"){
    if(agent || authorization?.permissions?.tenant_admin !== true) throw error(403,"Administrator access required");
    return activityResponse(env,fetchHealth);
  }
  if(pathname===apiPrefix+"workload"&&request.method==="GET"){
    // Existing Worker route requires tenant_admin before reaching this handler.
    // Only the server holds the Runner shared secret; never expose it to the UI.
    const origin=String(env?.PIPELINE_RUNNER_URL||"").trim().replace(/\/+$/,"");
    const secret=String(env?.PIPELINE_RUNNER_SHARED_SECRET||"").trim();
    if(origin!=="https://pipeline.chicagoshining.com"||!secret)
      throw error(503,"Authenticated runner workload diagnostics unavailable");
    let response,payload;
    try{
      response=await fetchHealth(origin+"/internal/workload/snapshot",{
        method:"GET",redirect:"manual",
        headers:{"X-Pipeline-Secret":secret,Accept:"application/json"},
        signal:AbortSignal.timeout(4500)
      });
      if(!response.ok)throw error(503,"Runner workload snapshot unavailable");
      payload=await response.json();
    }catch{
      throw error(503,"Runner workload snapshot unavailable");
    }
    if(payload?.ok!==true||payload?.enabled!==true||
      payload?.scope!=="single_windows_host")
      throw error(503,"Runner workload governor not verified");
    const finite=value=>value===null||value===undefined||value===""?
      null:Number.isFinite(Number(value))?Math.max(0,Number(value)):null;
    const metrics=payload.supabase_request_metrics||{};
    const scrubTraffic=entry=>entry&&typeof entry==="object"?{
      requests_last_two_minutes:finite(entry.requests_last_two_minutes),
      failures_last_two_minutes:finite(entry.failures_last_two_minutes),
      mean_latency_ms:finite(entry.mean_latency_ms),
      max_latency_ms:finite(entry.max_latency_ms),
    }:null;
    const allowedScopes=["photo_group","ratio","transfer","supabase_read",
      "supabase_write","worker_heavy","library_image_upload","library_image_classify"];
    const slots={};
    for(const scope of allowedScopes)
      slots[scope]=finite(payload.active_resource_slots?.[scope]);
    const rawHistory=Array.isArray(payload.runner_request_history)?
      payload.runner_request_history.slice(0,60):[];
    const history=rawHistory.filter(row=>
      row?.operation==="read"||row?.operation==="write")
      .map(row=>({
        minute_epoch:finite(row.minute_epoch),
        operation:row.operation,
        requests:finite(row.requests),
        failures:finite(row.failures),
        mean_latency_ms:finite(row.mean_latency_ms),
        max_latency_ms:finite(row.max_latency_ms),
      }));
    const circuit=supabaseCircuitSnapshot();
    return send({
      ok:true,
      observed_at_utc:clock().toISOString(),
      scope:"single_windows_host",
      runner:{
        active_jobs:finite(payload.active_jobs),
        queued_jobs:finite(payload.queued_jobs),
        paused_jobs:finite(payload.paused_jobs),
        active_worker_heavy:finite(payload.active_worker_heavy),
        combined_heavy_active:finite(payload.combined_heavy_active),
        active_photo_groups:finite(payload.active_photo_groups),
        max_jobs:finite(payload.max_jobs),
        max_photo_groups:finite(payload.max_photo_groups),
        max_ratio_workers:finite(payload.max_ratio_workers),
        max_db_reads:finite(payload.max_db_reads),
        max_db_writes:finite(payload.max_db_writes),
        resource_slots:slots,
        database_circuit_phase:["open","half_open","closed"]
          .includes(payload.database_circuit_phase)?
          payload.database_circuit_phase:"unknown",
        database_circuit_until_epoch:finite(payload.database_circuit_until_epoch),
        admission_paused:payload.admission_paused===true,
        recovery_read_only:payload.recovery_read_only===true,
        request_metrics:{
          read:scrubTraffic(metrics.read),
          write:scrubTraffic(metrics.write),
        },
        request_history:history,
        last_recovery:null,
        last_admission_decisions:null,
      },
      worker:{
        circuit_scope:"per_isolate",
        circuit_open:circuit.open===true,
        circuit_until:finite(circuit.open_until),
        circuit_failures:finite(circuit.failures),
        // Never relay raw SQL, URLs or trace details from error messages.
        circuit_reason:circuit.open?"Supabase timeout/overload threshold":"not_open",
      },
      limitations:[
        "Runner request metrics cover only supabase_pipeline REST calls",
        "Worker circuit is per isolate, not a global observed circuit",
        "Workload decision/recovery event ledger is not yet instrumented",
        "Queue and provider publishing state are not modified",
      ],
    });
  }
  if(pathname===apiPrefix+"catalog"&&request.method==="GET"){
    return send({ok:true,catalogVersion:QA_CATALOG.catalogVersion,tests:catalog,
      safeAutomations:["QA-DIAG-001","QA-CAT-001","QA-AT-001"],executionEnvironment:configuredQaEnvironment(env),writeAuthority:"Supabase"});
  }
  if(pathname===apiPrefix+"runs"){
    if(request.method==="GET"){
      const limit=Math.min(Math.max(Number(url.searchParams.get("limit")||20)||20,1),50);
      const page=await listPage(QA_RUNS_TABLE,null,null,limit,
        url.searchParams.get("cursor")||null,"Created At UTC");
      return send({ok:true,runs:page.records.map(exposeRun),next_cursor:page.offset,limited_to:limit});
    }
    if(request.method==="POST"){
      const body=await jsonBody(request),key=requestKey(body);
      const boundEnvironment=configuredQaEnvironment(env);
      const environment=body.environment===undefined?boundEnvironment:required(body.environment,"environment",40);
      if(environment!==boundEnvironment)throw error(400,"Selected QA environment is not configured on this Worker; no cross-environment testing");
      const runner=await verifiedRunnerVersion(env,fetchHealth);
      const snapshot={worker:QA_WORKER_BUILD,ui:QA_UI_BUILD,
        runner}; // Server-only observed Runner identity; never trust a browser claim.
      const identity={actor,environment,catalogRevision:QA_CATALOG.catalogVersion};
      const payload={environment,catalogRevision:QA_CATALOG.catalogVersion};
      const value=await writeOnce(QA_RUNS_TABLE,"run",key,identity,payload,()=>({
        "Run ID":"qa-"+crypto.randomUUID(),"Catalog Revision":QA_CATALOG.catalogVersion,
        "Environment":environment,"Deployment JSON":JSON.stringify(snapshot),
        "Created By":actor,"Created At UTC":clock().toISOString(),"Status":"Open"
      }));
      return send({ok:true,reused:value.reused,run:exposeRun(value.record)},value.reused?200:201);
    }
    throw error(405,"QA method not allowed");
  }
  const match=/^\/api\/admin\/qa\/runs\/(qa-[0-9a-f-]{36})(?:\/(results|approvals|waivers|finalize|gate|regressions|execute\/(QA-[A-Z0-9-]+)))?$/i.exec(pathname);
  if(!match)throw error(404,"Unknown QA endpoint");
  const runId=checkRunId(match[1]),operation=match[2]||"",testToExecute=match[3];
  const run=exposeRun(await runRow(runId));
  if(agent && request.method==="POST" && (run.createdBy!==actor ||
      !(operation==="results" || operation.startsWith("execute/"))))
    throw error(403,"QA agent may only record observations on its own runs");
  if(!operation&&request.method==="GET"){
    const events=await history(runId);
    const finished=events.filter(x=>x.kind==="RunFinalized");
    if(finished.length>1)throw error(409,"Conflicting QA finalization events");
    return send({ok:true,run:{...run,status:finished.length?"Finalized":"Open",
      finalizedAtUtc:finished[0]?.atUtc||null,
      releaseDecision:finished[0]?.payload?.decision||null},events});
  }
  if(operation==="regressions"&&request.method==="GET"){
    const baselineId=checkRunId(url.searchParams.get("baseline")||"");
    if(baselineId===runId)throw error(400,"Select a different baseline run");
    const baseline=exposeRun(await runRow(baselineId));
    if(baseline.catalogRevision!==run.catalogRevision)
      throw error(409,"Cannot compare different QA catalog revisions");
    const [previous,current]=await Promise.all([history(baselineId),history(runId)]);
    const regressions=compareQaRunResults(previous,current);
    return send({ok:true,baselineRunId:baselineId,currentRunId:runId,
      regressions,baselineTotal:previous.length,currentTotal:current.length});
  }
  if(operation==="gate"&&request.method==="GET"){
    const events=await history(runId);
    const gate=computeQaGate(catalog,events);
    const blockers=[...qaEvidenceIntegrityBlockers(events),
      ...qaDeploymentBlockers(run,configuredQaEnvironment(env))];
    if(run.catalogRevision!==QA_CATALOG.catalogVersion)
      blockers.push("QA catalog revision changed; create a new run before release");
    if(events.some(event=>["ManualResult","AutomatedObservation"].includes(event.kind)&&
       event.payload?.catalogVersion!==run.catalogRevision))
      blockers.push("QA history contains an observation with a mismatched catalog revision");
    if(!blockers.includes("Runner deployment is not attested")){
      const liveRunner=await verifiedRunnerVersion(env,fetchHealth);
      if(liveRunner!==run.deployment.runner)
        blockers.push("Runner deployment no longer matches the saved QA run or is unavailable");
    }
    const finished=events.filter(x=>x.kind==="RunFinalized");
    if(finished.length>1)blockers.push("Multiple finalization records require reconciliation");
    if(finished.length===1&&finished[0].payload?.decision!=="Approved")
      blockers.push("Run was finalized without release approval");
    if(blockers.length){gate.ready=false;gate.decision="Incomplete";}
    return send({ok:true,run,gate:{...gate,deploymentBlockers:blockers}});
  }
  if(request.method!=="POST"||!["results","approvals","waivers","finalize"].includes(operation)&&!operation.startsWith("execute/"))
    throw error(405,"QA method not allowed");
  // Historical runs remain readable, but new execution under a different
  // catalog would create a false green result from an obsolete procedure.
  if(run.catalogRevision!==QA_CATALOG.catalogVersion)
    throw error(409,"QA catalog revision changed; start a new run before recording results");
  if(run.environment!==configuredQaEnvironment(env))
    throw error(409,"QA run targets a different execution environment; use its original Worker");
  // Historical runs may still close as Rejected/Incomplete, but no old-build test writes.
  if(operation!=="finalize" &&
      (run.deployment?.worker!==QA_WORKER_BUILD||run.deployment?.ui!==QA_UI_BUILD))
    throw error(409,"QA run deployment has changed; start a new run");
  // Every mutation of one run uses the same conditional lease. This serializes
  // finalization against late result/approval requests across Worker isolates.
  return withQaIdempotencyLock(env.STUDIO_MEDIA,"run-write:"+runId,async()=>{
  const body=await jsonBody(request),key=requestKey(body);
  const existingEvents=await history(runId);
  const completed=existingEvents.filter(e=>e.kind==="RunFinalized");
  if(completed.length>1)throw error(409,"Conflicting QA finalization events");
  if(completed.length){
    if(operation!=="finalize")throw error(409,"This QA run is finalized; start another run");
    const replay=await list(QA_EVENTS_TABLE,"Idempotency Key","RunFinalized:"+key,2);
    if(replay.length!==1||replay[0].id!==completed[0].record_id)
      throw error(409,"Run already finalized; no new finalization is permitted");
    const original=exposeEvent(replay[0]);
    if(original.actorId!==actor)throw error(403,"Finalization replay requires the original administrator");
    if(body.decision!==original.payload.decision||
       String(body.notes||"").trim()!==String(original.payload.notes||"").trim())
      throw error(409,"Finalization request does not match the immutable event");
    return send({ok:true,reused:true,event:original});
  }
  let testId,kind,payload;
  if(operation==="results"){
    let result;
    try{result=validateManualResult(body);}catch(e){throw error(400,String(e?.message||"Invalid manual result"));}
    testId=result.testId;exactTest(testId);
    if(agent && (!result.notes || !result.evidence.length))
      throw error(400,"Agent observations require notes and evidence references");
    kind=agent?"AutomatedObservation":"ManualResult";
    payload={executionId:"qaex-"+crypto.randomUUID(),status:result.status,source:agent?"automated":"manual",
      notes:result.notes,evidence:result.evidence,catalogVersion:QA_CATALOG.catalogVersion,
      ...(agent?{requiresHumanApproval:true,assertionVersion:"qa-agent-external-v1",
        githubRunId:authorization.githubRunId,githubSha:authorization.githubSha}: {})};
  }else if(operation.startsWith("execute/")){
    testId=testToExecute;exactTest(testId);
    const enabled=new Set(["QA-DIAG-001","QA-CAT-001","QA-AT-001"]);
    if(!enabled.has(testId)||!SAFE_ASSERTIONS[testId])throw error(405,"Safe automation not enabled for this test");
    kind="AutomatedObservation";
    const existing=await list(QA_EVENTS_TABLE,"Idempotency Key",kind+":"+key,2);
    if(existing.length>1)throw error(409,"Duplicate QA assertion identity");
    if(existing.length===1){
      const old=exposeEvent(existing[0]);
      if(old.runId!==runId||old.testId!==testId||old.actorId!==actor)
        throw error(409,"Conflicting QA assertion identity");
      return send({ok:true,reused:true,event:old});
    }
    const observers={
      workerHealth:async({signal})=>{
        const target=new URL("/api/health",url.origin);
        const response=await fetchHealth(target.toString(),{method:"GET",redirect:"manual",
          headers:{Accept:"application/json"},signal});
        const health=await response.json();
        return {httpStatus:response.status,
          workerVersion:typeof health?.version==="string"?health.version:null};
      },
      catalogIntegrity:async()=>{
        const ids=new Set();let invalidCount=0;
        for(const t of catalog){
          if(!t.id||!t.title||!t.severity||!t.prerequisites?.length||
             !t.steps?.length||!t.expectedResults?.length||ids.has(t.id))invalidCount++;
          ids.add(t.id);
        }
        return {source:"versioned-catalog",catalogVersion:QA_CATALOG.catalogVersion,
          totalTests:catalog.length,uniqueIds:ids.size,invalidCount};
      },
      canonicalRun:async()=>{
        const result=await list(QA_RUNS_TABLE,"Run ID",runId,2);
        const record=result.length===1?result[0]:null;
        return {source:"Supabase",recordId:record?.id||null,
          expectedRunId:runId,runId:fields(record)["Run ID"]||null,
          createdAtUtc:fields(record)["Created At UTC"]||null};
      },
    };
    const evaluated=await executeQaAssertion({testId,scope:{},observers,now:clock});
    payload={executionId:"qaex-"+crypto.randomUUID(),status:evaluated.status,
      source:"automated",reason:evaluated.reason,
      evidence:evaluated.evidence?[evaluated.evidence]:[],
      startedAtUtc:evaluated.startedAtUtc,finishedAtUtc:evaluated.finishedAtUtc,
      catalogVersion:QA_CATALOG.catalogVersion,assertionVersion:"qa-registry-v2",
      requiresHumanApproval:true,
      ...(agent?{githubRunId:authorization.githubRunId,githubSha:authorization.githubSha}: {})};
  }else if(operation==="finalize"){
    const decision=required(body.decision,"release decision",20);
    if(!["Approved","Rejected","Incomplete"].includes(decision))
      throw error(400,"Invalid QA finalization decision");
    const notes=typeof body.notes==="string"?body.notes.trim():"";
    if(notes.length>2000)throw error(400,"Finalization notes too long");
    if(decision!=="Approved"&&!notes)
      throw error(400,"Rejected or incomplete runs require an explanation");
    if(decision==="Approved"){
      const gate=computeQaGate(catalog,existingEvents);
      const provenanceBlockers=qaDeploymentBlockers(run,configuredQaEnvironment(env));
      const liveRunner=await verifiedRunnerVersion(env,fetchHealth);
      if(!gate.ready||qaEvidenceIntegrityBlockers(existingEvents).length||
         provenanceBlockers.length||liveRunner!==run.deployment.runner||
         existingEvents.some(event=>["ManualResult","AutomatedObservation"].includes(event.kind)&&
           event.payload?.catalogVersion!==run.catalogRevision))
        throw error(409,"Cannot approve QA release while evidence or deployment is incomplete");
    }
    kind="RunFinalized";testId="QA-RUN";
    payload={decision,notes,catalogVersion:run.catalogRevision};
  }else if(operation==="approvals"){
    testId=required(body.testId,"testId",80);exactTest(testId);
    const executionId=required(body.executionId,"executionId",100);
    if(!/^qaex-[0-9a-f-]{36}$/i.test(executionId))throw error(400,"Invalid execution identity");
    if(!["Approved","Rejected"].includes(body.decision))throw error(400,"Invalid review decision");
    const events=await history(runId);
    const subject=events.find(x=>x.testId===testId&&x.payload?.executionId===executionId
      &&x.kind==="AutomatedObservation");
    if(!subject)throw error(404,"Only existing automated evidence can receive QA approval");
    if(subject.actorId===actor)throw error(403,"Independent reviewer required");
    kind="HumanApproval";
    payload={executionId,decision:body.decision,
      notes:typeof body.notes==="string"?body.notes.slice(0,2000):"",subjectActorId:subject.actorId};
  }else{
    testId=required(body.testId,"testId",80);exactTest(testId);
    const reason=required(body.reason,"waiver reason",2000);
    const expiresAtUtc=required(body.expiresAtUtc,"waiver expiration",60);
    if(!Number.isFinite(Date.parse(expiresAtUtc))||Date.parse(expiresAtUtc)<=clock().valueOf()||
       Date.parse(expiresAtUtc)>clock().valueOf()+30*86400000)throw error(400,"Waiver expiry must be within 30 days");
    kind="Waiver";payload={reason,expiresAtUtc,riskAccepted:true};
  }
  const semanticPayload={...payload,executionId:undefined}; // stable across retries before generated ID
  const identity={runId,testId,actor};
  const result=await writeOnce(QA_EVENTS_TABLE,kind,key,identity,semanticPayload,()=>({
    // HumanApproval points to the observed execution in payload.executionId,
    // but the approval is a *new immutable event* with its own unique ID.
    "Execution ID":kind==="HumanApproval"||kind==="Waiver"||kind==="RunFinalized"
      ?"qaex-"+crypto.randomUUID():payload.executionId,
    "Run ID":runId,"Test ID":testId,"Event Kind":kind,"Actor ID":actor,
    "Recorded At UTC":clock().toISOString(),"Payload JSON":JSON.stringify(payload)
  }));
  return send({ok:true,reused:result.reused,event:exposeEvent(result.record)},result.reused?200:201);
  });
}
