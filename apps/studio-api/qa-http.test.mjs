import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QA_CATALOG } from "./qa-catalog.mjs";
const expectedCatalog = JSON.parse(readFileSync(new URL("../../docs/qa-test-center/catalog.v1.json", import.meta.url), "utf8"));
const expectedTestCount = expectedCatalog.tests.length;
const requiredTestCount=expectedCatalog.tests.filter(t=>t.releaseGate!=="advisory").length;
import {handleQaApi,computeQaGate,compareQaRunResults,qaEvidenceIntegrityBlockers,qaDeploymentBlockers,QA_WORKER_BUILD,QA_UI_BUILD,QA_RUNS_TABLE,QA_EVENTS_TABLE,verifiedRunnerVersion} from "./qa-http.mjs";

function harness(overrides={}){
  const rows=new Map([[QA_RUNS_TABLE,[]],[QA_EVENTS_TABLE,[]]]);
  const leases=new Map();
  const bucket={
    async get(k){
      const v=leases.get(k);if(!v)return null;
      return {etag:v.etag,async text(){return v.body;}};
    },
    async put(k,body,{onlyIf}={}){
      const old=leases.get(k);
      if(old&&onlyIf?.etagMatches!==old.etag)return null;
      if(!old&&onlyIf?.headers?.get?.("If-None-Match")!=="*"&&onlyIf?.get?.("If-None-Match")!=="*")
        return null;
      const etag="e"+crypto.randomUUID();leases.set(k,{etag,body});return {etag};
    }
  };
  let seq=0;
  const qaLedger={
    async listPage(table,field,value,limit=50,offset=null,sortField=null){
      const entries=rows.get(table);assert.ok(entries,"only QA ledger tables may be read");
      let selected=entries;
      if(field){
        assert.ok(["Run ID","Idempotency Key"].includes(field));
        selected=selected.filter(row=>row.fields[field]===value);
      }
      if(sortField){
        assert.ok(["Created At UTC","Recorded At UTC"].includes(sortField));
        selected=[...selected].sort((a,b)=>String(b.fields[sortField]||"").localeCompare(String(a.fields[sortField]||"")));
      }
      const begin=offset===null?0:Number(offset);
      assert.ok(Number.isInteger(begin)&&begin>=0);
      return {records:selected.slice(begin,begin+limit),
        offset:begin+limit<selected.length?String(begin+limit):null};
    },
    async add(table,recordFields){
      const entries=rows.get(table);assert.ok(entries,"only QA ledger tables may be written");
      const record={id:"qa-sb-"+crypto.randomUUID(),fields:recordFields};
      entries.push(record);return record;
    }
  };
  const now=()=>new Date("2026-11-06T12:00:00.000Z");
  const base="https://studio.chicagoshining.com";
  function call(method,path,body,actor="recADMIN00000001",fetchHealth){
    const request=new Request(base+"/api/admin/qa/"+path,{
      method,headers:{"Content-Type":"application/json"},
      ...(body?{body:JSON.stringify(body)}:{})
    });
    return handleQaApi({request,url:new URL(request.url),env:{STUDIO_MEDIA:bucket,...overrides},
      authorization:typeof actor==="string"?{user:{record_id:actor}}:actor,qaLedger,clock:now,
      respond:(_request,_env,obj,status=200)=>new Response(JSON.stringify(obj),{status}),
      fetchHealth:fetchHealth || (async()=>new Response(JSON.stringify({version:"0.10.764"}),{status:200}))});
  }
  return {call,rows};
}
test("static QA catalog stays available without ledger credentials, but history fails closed",async()=>{
  const env={STUDIO_QA_EXECUTION_ENV:"production"};
  const base="https://studio.chicagoshining.com/api/admin/qa/";
  const respond=(_request,_env,payload,status=200)=>new Response(JSON.stringify(payload),{status});
  const invoke=(route)=>{
    const request=new Request(base+route,{method:"GET"});
    return handleQaApi({request,url:new URL(request.url),env,
      authorization:{user:{record_id:"recADMIN00000001"}},respond});
  };
  const response=await invoke("catalog");
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.writeAuthority,"Supabase");
  assert.equal(body.tests.length,expectedTestCount);
  await assert.rejects(()=>invoke("runs?limit=1"),e=>e.status===503&&/QA ledger URL unavailable/.test(e.message));
});

test("catalog exposes all versioned cases and read-only safe-check allowlist",async()=>{
  const h=harness(),r=await h.call("GET","catalog");const j=await r.json();
  assert.equal(r.status,200);assert.equal(j.tests.length,expectedTestCount);
  assert.deepEqual(QA_CATALOG,expectedCatalog);
  assert.deepEqual(j.tests.map(t=>t.id),expectedCatalog.tests.map(t=>t.id));
  const narrationCase=j.tests.find(t=>t.id==="QA-PROD-009");
  assert.equal(narrationCase?.severity,"Critical");
  assert.equal(narrationCase?.automation,"manual");
  assert.deepEqual(j.safeAutomations,["QA-DIAG-001","QA-CAT-001","QA-AT-001"]);
  assert.equal(j.writeAuthority,"Supabase");
});
test("single live Worker refuses staging or development execution flags",async()=>{
  for(const name of ["staging","development"]){
    const h=harness({STUDIO_QA_EXECUTION_ENV:name});
    await assert.rejects(()=>h.call("GET","catalog"),/Only production QA execution is configured/);
    assert.equal(h.rows.get(QA_RUNS_TABLE).length,0);
  }
});
test("QA environment selection cannot silently send staging tests to production",async()=>{
  const h=harness();
  await assert.rejects(h.call("POST","runs",{environment:"staging",client_request_id:"environment-12345678"}),
    /not configured on this Worker/);
  assert.equal(h.rows.get(QA_RUNS_TABLE).length,0);
});
test("run creation is server-stamped and repeated request IDs reuse canonical Supabase rows",async()=>{
  const h=harness(),input={environment:"production",client_request_id:"ui-run-12345678"};
  const first=await h.call("POST","runs",input);const p=await first.json();
  assert.equal(first.status,201);assert.match(p.run.runId,/^qa-/);
  assert.equal(p.run.createdBy,"recADMIN00000001");
  assert.equal(p.run.createdAtUtc,"2026-11-06T12:00:00.000Z");
  const duplicate=await h.call("POST","runs",input);const d=await duplicate.json();
  assert.equal(duplicate.status,200);assert.equal(d.reused,true);
  assert.equal(d.run.runId,p.run.runId);
  assert.equal(h.rows.get(QA_RUNS_TABLE).length,1);
});
test("failure requires notes and cannot fabricate Pass or insert a result",async()=>{
  const h=harness(),r=await (await h.call("POST","runs",{client_request_id:"ui-run-fail-01"})).json();
  await assert.rejects(()=>h.call("POST","runs/"+r.run.runId+"/results",
    {testId:"QA-DIAG-001",status:"Fail",client_request_id:"ui-event-fail01"}),/failure or block requires notes/);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,0);
});
test("manual Pass creates immutable event and gate still blocks unexecuted tests",async()=>{
  const h=harness(),created=await (await h.call("POST","runs",{client_request_id:"ui-run-manual01"})).json();
  const path="runs/"+created.run.runId+"/results";
  const body={testId:"QA-AUTH-001",status:"Pass",notes:"Verified 401 and 403.",
    client_request_id:"ui-event-0001"};
  const first=await h.call("POST",path,body);assert.equal(first.status,201);
  const replay=await h.call("POST",path,body);assert.equal(replay.status,200);
  assert.equal((await replay.json()).reused,true);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,1);
  const gate=await (await h.call("GET","runs/"+created.run.runId+"/gate")).json();
  assert.equal(gate.gate.ready,false);assert.equal(gate.gate.passed.length,1);
  assert.equal(gate.gate.blocked.length,requiredTestCount-1);
  assert.equal(gate.gate.total,requiredTestCount);
  assert.equal(gate.gate.advisory.length,expectedTestCount-requiredTestCount);
});
test("falsely healthy assertion never passes and automated Pass needs independent approval",async()=>{
  const h=harness(),created=await (await h.call("POST","runs",{client_request_id:"ui-run-auto001"})).json();
  const id=created.run.runId,path="runs/"+id+"/execute/QA-DIAG-001";
  const failed=await (await h.call("POST",path,{client_request_id:"ui-automate-fail01"},
    "recADMIN00000001",async()=>new Response(JSON.stringify({version:"0.10.764"}),{status:503}))).json();
  assert.equal(failed.event.payload.status,"Fail");
  const passed=await (await h.call("POST",path,{client_request_id:"ui-automate-pass01"})).json();
  assert.equal(passed.event.payload.status,"Pass");
  let g=(await (await h.call("GET","runs/"+id+"/gate")).json()).gate;
  assert.ok(g.pendingHuman.includes("QA-DIAG-001"));
  await assert.rejects(()=>h.call("POST","runs/"+id+"/approvals",
    {testId:"QA-DIAG-001",executionId:passed.event.payload.executionId,
    decision:"Approved",client_request_id:"ui-self-approve01"}),/Independent reviewer required/);
  const reviewed=await (await h.call("POST","runs/"+id+"/approvals",{
    testId:"QA-DIAG-001",executionId:passed.event.payload.executionId,
    decision:"Approved",client_request_id:"ui-review-approve01"
  },"recADMIN00000002")).json();
  // Observation and review are separate ledger events; the review payload
  // refers to the observed execution, but its own execution ID is distinct.
  assert.equal(reviewed.event.payload.executionId,passed.event.payload.executionId);
  assert.notEqual(reviewed.event.executionId,passed.event.executionId);
  const eventRows=h.rows.get(QA_EVENTS_TABLE);
  assert.equal(new Set(eventRows.map(x=>x.fields["Execution ID"])).size,eventRows.length);
  g=(await (await h.call("GET","runs/"+id+"/gate")).json()).gate;
  assert.ok(g.passed.includes("QA-DIAG-001"));
  assert.ok(!g.pendingHuman.includes("QA-DIAG-001"));
  assert.equal(g.ready,false);
});
test("unregistered automation cannot execute arbitrary tests, scripts, URLs or publishing",async()=>{
  const h=harness(),created=await (await h.call("POST","runs",{client_request_id:"ui-run-deny001"})).json();
  await assert.rejects(()=>h.call("POST","runs/"+created.run.runId+"/execute/QA-AUTH-001",
    {client_request_id:"ui-deny-script01",script:"fetch('https://evil.invalid')"}),/Safe automation not enabled/);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,0);
});
test("gate rejects failures even if a human later reviewed an older pass",()=>{
 const cases=[{id:"QA-DIAG-001"}];
 const events=[
 {testId:"QA-DIAG-001",kind:"AutomatedObservation",atUtc:"2026-11-06T10:00:00Z",actorId:"u1",
  payload:{executionId:"qaex-old",status:"Pass"}},
 {testId:"QA-DIAG-001",kind:"HumanApproval",atUtc:"2026-11-06T11:00:00Z",actorId:"u2",
  payload:{executionId:"qaex-old",decision:"Approved"}},
 {testId:"QA-DIAG-001",kind:"ManualResult",atUtc:"2026-11-06T12:00:00Z",actorId:"u1",
  payload:{executionId:"qaex-new",status:"Fail"}},
 ];
 const gate=computeQaGate(cases,events);
 assert.equal(gate.ready,false);assert.deepEqual(gate.failed,["QA-DIAG-001"]);
});

test("regression comparator flags failing and missing cases without rewriting saved evidence",()=>{
 const old=[
  {testId:"QA-DIAG-001",kind:"ManualResult",atUtc:"2026-11-05T10:00:00Z",payload:{executionId:"qaex-1",status:"Pass"}},
  {testId:"QA-AUTH-001",kind:"ManualResult",atUtc:"2026-11-05T10:01:00Z",payload:{executionId:"qaex-2",status:"Pass"}},
  {testId:"QA-CAT-001",kind:"ManualResult",atUtc:"2026-11-05T10:02:00Z",payload:{executionId:"qaex-3",status:"Fail"}},
 ];
 const current=[
  {testId:"QA-DIAG-001",kind:"ManualResult",atUtc:"2026-11-06T10:00:00Z",payload:{executionId:"qaex-4",status:"Fail"}},
 ];
 const r=compareQaRunResults(old,current);
 assert.deepEqual(r.map(x=>({id:x.testId,to:x.to})),[
   {id:"QA-DIAG-001",to:"Fail"},
   {id:"QA-AUTH-001",to:"Not run"}
 ]);
 assert.equal(r[0].baselineExecutionId,"qaex-1");
 assert.equal(old[0].payload.status,"Pass");
});
test("same-catalog historical runs have bounded read-only regression endpoint",async()=>{
 const h=harness();
 const previous=(await (await h.call("POST","runs",{client_request_id:"run-regression-prev01"})).json()).run;
 const current=(await (await h.call("POST","runs",{client_request_id:"run-regression-now01"})).json()).run;
 await h.call("POST","runs/"+previous.runId+"/results",{
  client_request_id:"event-regression-prev01",testId:"QA-AUTH-001",status:"Pass",
  notes:"Pass from older run"
 });
 const r=await h.call("GET","runs/"+current.runId+"/regressions?baseline="+previous.runId);
 const body=await r.json();
 assert.equal(r.status,200);
 assert.equal(body.regressions.length,1);
 assert.equal(body.regressions[0].to,"Not run");
 assert.equal(h.rows.get(QA_EVENTS_TABLE).length,1);
});

test("catalog-integrity auto assertion records observed schema, not guessed Pass",async()=>{
  const h=harness(),created=await (await h.call("POST","runs",{client_request_id:"ui-run-cat-0001"})).json();
  const result=await (await h.call("POST","runs/"+created.run.runId+"/execute/QA-CAT-001",
    {client_request_id:"ui-check-catalog01"})).json();
  assert.equal(result.event.payload.status,"Pass");
  assert.equal(result.event.payload.evidence[0].totalTests,expectedTestCount);
  assert.equal(result.event.payload.evidence[0].invalidCount,0);
  assert.equal(result.event.payload.requiresHumanApproval,true);
});
test("Supabase canonical QA run assertion only passes on observed canonical row",async()=>{
  const h=harness(),created=await (await h.call("POST","runs",{client_request_id:"ui-run-at-00001"})).json();
  const found=await (await h.call("POST","runs/"+created.run.runId+"/execute/QA-AT-001",
    {client_request_id:"ui-check-at-00001"})).json();
  assert.equal(found.event.payload.status,"Pass");
  assert.equal(found.event.payload.evidence[0].runId,created.run.runId);
  assert.equal(found.event.payload.evidence[0].source,"Supabase");
  assert.ok(found.event.payload.evidence[0].recordId);
});


test("Runner attestation requires Supabase write authority at fixed health origin",async()=>{
  let calls=0;
  const healthy=async()=>{
    calls++;
    return new Response(JSON.stringify({ok:true,service:"pipeline-runner",
      version:"2026-11-05-video-watermark-scale-v2",studio_write_source:"airtable"}),{status:200});
  };
  assert.equal(await verifiedRunnerVersion({PIPELINE_RUNNER_URL:"https://unknown.example.com"},healthy),"unverified");
  assert.equal(calls,0);
  assert.equal(await verifiedRunnerVersion({PIPELINE_RUNNER_URL:"https://pipeline.chicagoshining.com"},healthy),
    "unverified");
  assert.equal(calls,1);
  const supabaseWrite=async()=>new Response(JSON.stringify({ok:true,service:"pipeline-runner",
    version:"v1",studio_write_source:"supabase"}),{status:200});
  assert.equal(await verifiedRunnerVersion({PIPELINE_RUNNER_URL:"https://pipeline.chicagoshining.com"},supabaseWrite),
    "v1");
  const invalid=async()=>new Response(JSON.stringify({ok:true,service:"pipeline-runner",
    version:"v1",studio_write_source:"mystery"}),{status:200});
  assert.equal(await verifiedRunnerVersion({PIPELINE_RUNNER_URL:"https://pipeline.chicagoshining.com"},invalid),
    "unverified");
  assert.equal(await verifiedRunnerVersion({PIPELINE_RUNNER_URL:"https://pipeline.chicagoshining.com"},
    async()=>{throw new Error("offline");}),"unverified");
});


test("historical runs remain readable but a newer catalog refuses writes and release approval",async()=>{
  const h=harness();
  const created=(await (await h.call("POST","runs",{client_request_id:"run-catalog-drift-001"})).json()).run;
  const canonical=h.rows.get(QA_RUNS_TABLE).find(x=>x.fields["Run ID"]===created.runId);
  canonical.fields["Catalog Revision"]="2026-10-31.1";
  const history=await (await h.call("GET","runs/"+created.runId)).json();
  assert.equal(history.ok,true);
  assert.equal(history.run.catalogRevision,"2026-10-31.1");
  const gate=await (await h.call("GET","runs/"+created.runId+"/gate")).json();
  assert.equal(gate.gate.ready,false);
  assert.equal(gate.gate.decision,"Incomplete");
  assert.ok(gate.gate.deploymentBlockers.some(x=>/catalog revision changed/i.test(x)));
  await assert.rejects(()=>h.call("POST","runs/"+created.runId+"/results",{
    testId:"QA-AUTH-001",status:"Pass",notes:"Legacy case",client_request_id:"result-old-catalog001"
  }),/QA catalog revision changed/);
  await assert.rejects(()=>h.call("POST","runs/"+created.runId+"/execute/QA-DIAG-001",{
    client_request_id:"assert-old-catalog01"
  }),/QA catalog revision changed/);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,0);
});

test("run gate detects an event whose catalog provenance no longer matches the run",async()=>{
  const h=harness();
  const created=(await (await h.call("POST","runs",{client_request_id:"run-event-version-001"})).json()).run;
  const posted=await h.call("POST","runs/"+created.runId+"/results",{
    client_request_id:"event-mismatched-001",testId:"QA-AUTH-001",status:"Pass",
    notes:"Observed authorized and denied API responses."
  });
  assert.equal(posted.status,201);
  const event=h.rows.get(QA_EVENTS_TABLE)[0];
  const payload=JSON.parse(event.fields["Payload JSON"]);
  payload.catalogVersion="obsolete-version";
  event.fields["Payload JSON"]=JSON.stringify(payload);
  const gate=await (await h.call("GET","runs/"+created.runId+"/gate")).json();
  assert.equal(gate.gate.ready,false);
  assert.ok(gate.gate.deploymentBlockers.some(x=>/mismatched catalog revision/i.test(x)));
});


test("a completed QA run is finalized by append-only event, never by rewriting the run row",async()=>{
  const h=harness();
  const created=(await (await h.call("POST","runs",{client_request_id:"qa-finish-run-001"})).json()).run;
  const payload={decision:"Incomplete",notes:"Integration acceptance still pending",client_request_id:"qa-finish-event-001"};
  const first=await h.call("POST","runs/"+created.runId+"/finalize",payload);
  assert.equal(first.status,201);
  const result=await first.json();
  assert.equal(result.event.kind,"RunFinalized");
  assert.equal(result.event.payload.decision,"Incomplete");
  const saved=(await (await h.call("GET","runs/"+created.runId)).json());
  assert.equal(saved.run.status,"Finalized");
  assert.equal(saved.run.releaseDecision,"Incomplete");
  assert.equal(saved.run.finalizedAtUtc,"2026-11-06T12:00:00.000Z");
  const canonical=h.rows.get(QA_RUNS_TABLE)[0].fields;
  assert.equal(canonical.Status,"Open","run row must stay immutable");
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,1,"one append only final event");
  const gate=(await (await h.call("GET","runs/"+created.runId+"/gate")).json()).gate;
  assert.equal(gate.ready,false);
  assert.ok(gate.deploymentBlockers.some(x=>/finalized without release approval/i.test(x)));
  const replay=await h.call("POST","runs/"+created.runId+"/finalize",payload);
  assert.equal(replay.status,200);assert.equal((await replay.json()).reused,true);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,1);
  await assert.rejects(()=>h.call("POST","runs/"+created.runId+"/results",{
    client_request_id:"qa-closed-result-001",testId:"QA-AUTH-001",
    status:"Pass",notes:"Should not write"
  }),/run is finalized/);
  await assert.rejects(()=>h.call("POST","runs/"+created.runId+"/finalize",{
    decision:"Rejected",notes:"Changed mind",client_request_id:"qa-finish-event-002"
  }),/already finalized/);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,1);
});
test("release Approved cannot finalize an incomplete or unattested run",async()=>{
  const h=harness();
  const created=(await (await h.call("POST","runs",{client_request_id:"qa-reject-approval-001"})).json()).run;
  await assert.rejects(()=>h.call("POST","runs/"+created.runId+"/finalize",{
    decision:"Approved",notes:"",client_request_id:"qa-finalize-deny-001"
  }),/Cannot approve QA release/);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,0);
});


test("no manual Pass can silently clear a release gate without observed notes or evidence",async()=>{
  const h=harness();
  const created=(await (await h.call("POST","runs",{client_request_id:"run-pass-proof-001"})).json()).run;
  await assert.rejects(()=>h.call("POST","runs/"+created.runId+"/results",{
    client_request_id:"result-no-evidence-001",testId:"QA-AUTH-001",status:"Pass"
  }),/Pass requires observed notes or evidence/);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,0);
  const evidenceOnly=await h.call("POST","runs/"+created.runId+"/results",{
    client_request_id:"result-evidence-only001",testId:"QA-AUTH-001",status:"Pass",
    evidence:[{kind:"reference",reference:"CI run 12345, unauthorized access 403"}]
  });
  assert.equal(evidenceOnly.status,201);
  const saved=await evidenceOnly.json();
  assert.equal(saved.event.payload.evidence.length,1);
});

test("release evidence audit blocks imported blank manual Pass and untrusted automated Pass",()=>{
 const executionId="qaex-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 const manual={testId:"QA-AUTH-001",kind:"ManualResult",actorId:"recADMIN00000001",
 atUtc:"2026-11-06T11:00:00.000Z",payload:{executionId,status:"Pass",notes:"",evidence:[]}};
 const automated={testId:"QA-DIAG-001",kind:"AutomatedObservation",actorId:"recADMIN00000001",
 atUtc:"2026-11-06T11:01:00.000Z",payload:{executionId,status:"Pass",source:"automated",
 requiresHumanApproval:true,evidence:[]}};
 const blockers=qaEvidenceIntegrityBlockers([manual,automated]);
 assert.ok(blockers.some(x=>x.includes("QA-AUTH-001")&&x.includes("notes or evidence")));
 assert.ok(blockers.some(x=>x.includes("QA-DIAG-001")&&x.includes("trusted evidence")));
 assert.deepEqual(qaEvidenceIntegrityBlockers([
 {...manual,payload:{...manual.payload,notes:"Verified 401 from anonymous request"}},
 {...automated,payload:{...automated.payload,evidence:[{httpStatus:200,workerVersion:"0.10.765"}]}},
 ]),[]);
});
test("HTTP release gate exposes missing canonical Pass evidence",async()=>{
 const h=harness(),created=await (await h.call("POST","runs",{client_request_id:"run-gate-audit-001"})).json();
 const runId=created.run.runId;
 h.rows.get(QA_EVENTS_TABLE).push({id:"recEXAMPLE0000001",fields:{
 "Execution ID":"qaex-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","Run ID":runId,
 "Test ID":"QA-AUTH-001","Event Kind":"ManualResult",
 "Actor ID":"recADMIN00000001","Recorded At UTC":"2026-11-06T11:05:00.000Z",
 "Payload JSON":JSON.stringify({
 executionId:"qaex-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",status:"Pass",source:"manual",
 notes:"",evidence:[],catalogVersion:created.run.catalogRevision,
 }),
 }});
 const g=await (await h.call("GET","runs/"+runId+"/gate")).json();
 assert.equal(g.gate.ready,false);
 assert.ok(g.gate.deploymentBlockers.some(x=>x.includes("QA-AUTH-001")&&x.includes("notes or evidence")));
});

test("independent automated Pass requires review scoped to exact test and observer",()=>{
 const observation={
   testId:"QA-DIAG-001",kind:"AutomatedObservation",actorId:"u1",atUtc:"2026-11-06T12:00:00.000Z",
   payload:{executionId:"qaex-11111111-1111-4111-8111-111111111111",status:"Pass"}
 };
 const approved={
   testId:"QA-DIAG-001",kind:"HumanApproval",actorId:"u2",atUtc:"2026-11-06T12:01:00.000Z",
   payload:{executionId:observation.payload.executionId,decision:"Approved",subjectActorId:"u1"}
 };
 const cases=[{id:"QA-DIAG-001"}];
 assert.equal(computeQaGate(cases,[observation,approved]).ready,true);
 const wrongTest={...approved,testId:"QA-CAT-001"};
 assert.equal(computeQaGate(cases,[observation,wrongTest]).ready,false);
 const wrongSubject={...approved,payload:{...approved.payload,subjectActorId:"u3"}};
 assert.equal(computeQaGate(cases,[observation,wrongSubject]).ready,false);
 const sameActor={...approved,actorId:"u1"};
 assert.equal(computeQaGate(cases,[observation,sameActor]).ready,false);
});
test("replaying a finalized QA decision as a different admin is denied",async()=>{
 const h=harness(),created=await (await h.call("POST","runs",{
   client_request_id:"run-replay-owner-001"
 })).json();
 const body={decision:"Incomplete",notes:"Testing remains pending",
   client_request_id:"finish-replay-owner-001"};
 const first=await h.call("POST","runs/"+created.run.runId+"/finalize",body,"recADMIN00000001");
 assert.equal(first.status,201);
 await assert.rejects(()=>h.call("POST","runs/"+created.run.runId+"/finalize",body,
   "recADMIN00000002"),/original administrator/);
 const own=await h.call("POST","runs/"+created.run.runId+"/finalize",body,"recADMIN00000001");
 assert.equal(own.status,200);
 assert.equal(h.rows.get(QA_EVENTS_TABLE).length,1);
});


test("missing, wrong-environment or stale build metadata blocks QA release provenance",()=>{
 const valid={environment:"production",deployment:{worker:QA_WORKER_BUILD,ui:QA_UI_BUILD,runner:"runner-attested-123"}};
 assert.deepEqual(qaDeploymentBlockers(valid,"production"),[]);
 for(const runner of [undefined,null,"","unverified","not-deployed"]){
   const bad={...valid,deployment:{...valid.deployment,runner}};
   assert.ok(qaDeploymentBlockers(bad,"production").includes("Runner deployment is not attested"));
 }
 assert.ok(qaDeploymentBlockers(valid,"staging").some(x=>/different execution environment/.test(x)));
 assert.ok(qaDeploymentBlockers({...valid,deployment:{...valid.deployment,worker:"old-worker"}},"production")
   .some(x=>/Worker deployment does not match/.test(x)));
 assert.ok(qaDeploymentBlockers({...valid,deployment:{...valid.deployment,ui:"old-ui"}},"production")
   .some(x=>/Studio UI deployment does not match/.test(x)));
});
test("foreign QA runs cannot accept results and stale-build runs remain readable but not writable",async()=>{
 const h=harness();
 const run=(await(await h.call("POST","runs",{client_request_id:"qa-provenance-run-001"})).json()).run;
 const row=h.rows.get(QA_RUNS_TABLE)[0];
 row.fields.Environment="staging";
 await assert.rejects(()=>h.call("POST","runs/"+run.runId+"/results",{
   client_request_id:"qa-provenance-result-1",testId:"QA-AUTH-001",status:"Pass",notes:"Observed 403"
 }),/different execution environment/);
 let gate=(await(await h.call("GET","runs/"+run.runId+"/gate")).json()).gate;
 assert.ok(gate.deploymentBlockers.some(x=>/different execution environment/.test(x)));
 row.fields.Environment="production";
 row.fields["Deployment JSON"]=JSON.stringify({worker:"old-worker",ui:"old-ui",runner:"unverified"});
 await assert.rejects(()=>h.call("POST","runs/"+run.runId+"/results",{
   client_request_id:"qa-provenance-result-2",testId:"QA-AUTH-001",status:"Pass",notes:"Observed 403"
 }),/QA run deployment has changed/);
 gate=(await(await h.call("GET","runs/"+run.runId+"/gate")).json()).gate;
 assert.ok(gate.deploymentBlockers.some(x=>/Worker deployment does not match/.test(x)));
 assert.equal(h.rows.get(QA_EVENTS_TABLE).length,0);
});


test("Admin workload diagnostics proxy is read-only, bounded and never exposes runner secrets",async()=>{
  const secret="integration-unit-secret";
  const h=harness({
    PIPELINE_RUNNER_URL:"https://pipeline.chicagoshining.com",
    PIPELINE_RUNNER_SHARED_SECRET:secret,
  });
  let calls=0;
  const response=await h.call("GET","workload",undefined,"recADMIN00000001",async(url,options)=>{
    calls++;
    assert.equal(url,"https://pipeline.chicagoshining.com/internal/workload/snapshot");
    assert.equal(options.method,"GET");
    assert.equal(options.redirect,"manual");
    assert.equal(options.headers["X-Pipeline-Secret"],secret);
    return new Response(JSON.stringify({
      ok:true,enabled:true,scope:"single_windows_host",
      active_jobs:1,queued_jobs:7,paused_jobs:2,
      active_worker_heavy:1,combined_heavy_active:2,
      active_photo_groups:3,max_jobs:2,max_photo_groups:4,
      max_ratio_workers:2,max_db_reads:6,max_db_writes:3,
      active_resource_slots:{photo_group:3,transfer:1,supabase_read:2},
      database_circuit_phase:"closed",admission_paused:false,
      supabase_request_metrics:{
        read:{requests_last_two_minutes:24,failures_last_two_minutes:0,
          mean_latency_ms:10,max_latency_ms:40},
      },
      runner_request_history:[
        {minute_epoch:29923418,operation:"read",requests:10,failures:0,
         mean_latency_ms:12,max_latency_ms:24},
        {minute_epoch:29923418,operation:"invalid",requests:999},
      ],
      hostile_secret:"do-not-echo",
      last_recovery:{claimed:"never"},
    }),{status:200});
  });
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.ok,true);
  assert.equal(result.runner.queued_jobs,7);
  assert.equal(result.runner.combined_heavy_active,2);
  assert.equal(result.runner.request_history.length,1);
  assert.equal(result.runner.request_metrics.read.requests_last_two_minutes,24);
  assert.equal(result.runner.request_metrics.write,null);
  assert.equal(result.runner.last_recovery,null);
  assert.equal(result.worker.circuit_scope,"per_isolate");
  assert.equal(calls,1);
  assert.equal(h.rows.get(QA_RUNS_TABLE).length,0);
  assert.equal(h.rows.get(QA_EVENTS_TABLE).length,0);
  assert.doesNotMatch(JSON.stringify(result),/do-not-echo|integration-unit-secret/);
});

test("Admin workload diagnostics fails closed on untrusted URL, missing key, broker outage and bad snapshot",async()=>{
  const baseEnv={
    PIPELINE_RUNNER_URL:"https://pipeline.chicagoshining.com",
    PIPELINE_RUNNER_SHARED_SECRET:"test-secret",
  };
  let called=false;
  for(const env of [
    {...baseEnv,PIPELINE_RUNNER_URL:"https://unsafe.example.test"},
    {...baseEnv,PIPELINE_RUNNER_SHARED_SECRET:""},
  ]){
    const h=harness(env);
    await assert.rejects(()=>h.call("GET","workload",undefined,"recADMIN00000001",async()=>{
      called=true;
      return new Response(JSON.stringify({ok:true,enabled:true}),{status:200});
    }),e=>e.status===503);
  }
  assert.equal(called,false);
  const h=harness(baseEnv);
  await assert.rejects(()=>h.call("GET","workload",undefined,"recADMIN00000001",
    async()=>new Response(JSON.stringify({ok:false}),{status:503})),e=>e.status===503);
  await assert.rejects(()=>h.call("GET","workload",undefined,"recADMIN00000001",
    async()=>new Response(JSON.stringify({ok:true,enabled:true,scope:"wrong"}),{status:200})),
    e=>e.status===503);
});

test("QA workload dashboard requires an explicit manual refresh, never auto polls the runner",()=>{
  const source=readFileSync(new URL("../studio-web/assets/qa-test-center.js",import.meta.url),"utf8");
  assert.match(source,/\$\("qaWorkloadRefresh"\)\?\.addEventListener\("click",loadWorkload\)/);
  assert.match(source,/async function loadWorkload\(/);
  const initial=source.slice(source.indexOf("async function initialize()"),source.indexOf('$("qaSearch")?.addEventListener'));
  assert.doesNotMatch(initial,/loadWorkload\(/);
});


test("agent observations are not human passes, cannot review or finalize, and may not write other runs",async()=>{
 const h=harness(),agent={user:{record_id:"service:studio-quality-agent"},qaAgent:true,githubRunId:"123",githubSha:"a".repeat(40)};
 const created=await (await h.call("POST","runs",{client_request_id:"agent-run-12345"},agent)).json();
 const path="runs/"+created.run.runId;
 const body={testId:"QA-AUTH-001",status:"Pass",notes:"Observed evidence",evidence:[{kind:"github",reference:"https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/123"}],client_request_id:"agent-event-12345"};
 await assert.rejects(()=>h.call("POST",path+"/results",{...body,evidence:[]},agent),/require notes and evidence/);
 const result=await (await h.call("POST",path+"/results",body,agent)).json();
 assert.equal(result.event.kind,"AutomatedObservation");
 assert.equal(result.event.payload.requiresHumanApproval,true);
 assert.equal(result.event.payload.githubRunId,"123");
 const again=await (await h.call("POST",path+"/results",body,agent)).json();
 assert.equal(again.reused,true);
 const gate=await (await h.call("GET",path+"/gate",undefined,agent)).json();
 assert.ok(gate.gate.pendingHuman.includes("QA-AUTH-001"));
 for(const route of ["approvals","waivers","finalize"])
   await assert.rejects(()=>h.call("POST",path+"/"+route,{client_request_id:"agent-forbidden-123"},agent),e=>e.status===403);
 const human=await (await h.call("POST","runs",{client_request_id:"human-run-12345"})).json();
 await assert.rejects(()=>h.call("POST","runs/"+human.run.runId+"/results",body,agent),e=>e.status===403);
 assert.equal(h.rows.get(QA_EVENTS_TABLE).length,1);
});

test("advisories never block required-pass gate, critical and unknown remain required",()=>{
 const cases=[{id:"QA-AUTH-001",severity:"Critical"},{id:"QA-INS-002",severity:"Medium",releaseGate:"advisory"},{id:"QA-GATE-002",severity:"High",releaseGate:"advisory"}];
 const event=(testId,status)=>({testId,kind:"ManualResult",actorId:"admin",atUtc:"2026-12-07T12:00:00Z",payload:{executionId:"qaex-evidence",status}});
 const result=computeQaGate(cases,[event("QA-AUTH-001","Pass"),event("QA-INS-002","Fail")]);
 assert.equal(result.ready,true);assert.deepEqual(result.failed,[]);assert.equal(result.total,1);
 assert.deepEqual(result.advisory.map(x=>[x.testId,x.status]),[["QA-INS-002","Fail"],["QA-GATE-002","Not run"]]);
 for(const status of ["Fail","Blocked","Error","Needs Review"])assert.equal(computeQaGate(cases,[event("QA-AUTH-001",status)]).ready,false);
 assert.equal(computeQaGate([cases[1]],[]).ready,false);
 assert.equal(computeQaGate([{id:"QA-AUTH-001",severity:"Critical",releaseGate:"advisory"}],[]).ready,false);
 assert.equal(computeQaGate([{id:"QA-UNKNOWN",severity:"Low",releaseGate:"advisory"}],[]).ready,false);
 assert.equal(computeQaGate([{id:"QA-INS-002",severity:"Critical",releaseGate:"advisory"}],[]).ready,false);
});
test("catalog allows repeated photos while preserving order",()=>{
 const t=expectedCatalog.tests.find(t=>t.id==="QA-IDEA-003");
 assert.match(t.expectedResults.join(" "),/exact order persist/);
 assert.match(t.expectedResults.join(" "),/repetition alone is never a failure or block/);
 assert.equal(t.releaseGate,undefined);
 assert.equal(expectedCatalog.tests.filter(t=>t.releaseGate==="advisory"&&t.severity==="Critical").length,0);
});
