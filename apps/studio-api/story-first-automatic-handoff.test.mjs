import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {queueApprovedStoryFirst,approvedStoryHandoffNotes,storyHandoffMatches,
  storyFirstAutomaticHandoffEnabled,hasStoryHandoffApproval} from "./story-first-automatic-handoff.mjs";
const id=n=>"rec"+String(n).padStart(14,"0");
const idea={id:id(1),fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:"script_a_short",
 Candidate_Status:"Generated",Content_Profile:[id(2)]}};
const story={profile_id:id(2),target_seconds:20,scenes:[{assigned_asset_id:id(3),time:"0-10",voiceover:"First scene",visual:"Fountain",media:"video",on_screen_text:"Chicago"},
 {assigned_asset_id:id(4),time:"10-20",voiceover:"Second scene",visual:"Skyline",media:"photo",voiceover_instagram:"At night"}]};
const approved={story,ids:[id(3),id(4)]};
const exact={schema:"story-first-production.1",profile_id:story.profile_id,target_seconds:story.target_seconds,
 scenes:story.scenes.map(s=>({...s,asset_id:s.assigned_asset_id}))};
const notes="[story-first-production.1] "+JSON.stringify(exact);
const draft={id:id(5),fields:{Idea_Candidate:[idea.id],Request_Status:"Draft",Production_Notes:notes}};
const flags={STUDIO_PRODUCTION_MODE_CAPTURE:"true",STUDIO_PRODUCTION_MODE_ROUTING:"true",
 STUDIO_PRODUCTION_EDITOR_GUARD:"true",STUDIO_STORYBOARD_AUTO_HANDOFF:"true"};
function harness({source=idea,existing=[],job=null,verify=approved,loaded=draft,verified=draft}={}) {
  const calls=[];
  return {calls,args:{idea:source,verifyStory:async()=>{calls.push("verifyStory");return verify;},
    listRequests:async()=>{calls.push("listRequests");return existing;},
    loadRequest:async()=>{calls.push("loadRequest");return loaded;},
    readJob:async()=>{calls.push("readJob");return job;},
    createDraft:async()=>{calls.push("createDraft");return draft;},
    verifyDraft:async()=>{calls.push("verifyDraft");return verified;},
    commitRequestApproval:async(d,n)=>{calls.push("commitRequestApproval");return {...d,fields:{...d.fields,Production_Notes:n}};},
    commitIdeaAcceptance:async(i)=>{calls.push("commitIdeaAcceptance");return {...i,fields:{...i.fields,Candidate_Status:"Approved"}};},
    enqueue:async(i,p)=>{calls.push("enqueue");assert.equal(i,idea.id);assert.equal(p,story.profile_id);return {status:"queued"};}}};
}
test("handoff activation requires capture, routing, editor guard and dedicated flag",()=>{
  assert.equal(storyFirstAutomaticHandoffEnabled({}),false);
  assert.equal(storyFirstAutomaticHandoffEnabled(flags),true);
  for(const key of Object.keys(flags))assert.equal(storyFirstAutomaticHandoffEnabled({...flags,[key]:"false"}),false);
});
test("exact approved scenes and narration retained; routing metadata is idempotent and never truncated",()=>{
  const n=approvedStoryHandoffNotes(notes);
  assert.equal(approvedStoryHandoffNotes(n),n);
  assert.ok(n.includes(notes));
  assert.ok(n.includes("ez-photo-wait=off"));
  assert.ok(hasStoryHandoffApproval({fields:{Production_Notes:n}}));
  assert.throws(()=>approvedStoryHandoffNotes(""),/missing/);
  assert.throws(()=>approvedStoryHandoffNotes(notes+"\n"+notes),/ambiguous/);
  assert.throws(()=>approvedStoryHandoffNotes("x".repeat(10000)+"\n"+notes),/limit/);
  assert.equal(storyHandoffMatches(draft,approved),true);
  const altered={...exact,scenes:exact.scenes.map((s,i)=>i===0?{...s,voiceover:"Wrong script"}:s)};
  assert.equal(storyHandoffMatches({...draft,fields:{...draft.fields,Production_Notes:"[story-first-production.1] "+JSON.stringify(altered)}},approved),false);
});
test("explicit storyboard approval validates actual source before create, commits exact notes and acceptance before queue",async()=>{
  const {args,calls}=harness();
  const receipt=await queueApprovedStoryFirst(args);
  assert.deepEqual(calls,["verifyStory","listRequests","readJob","createDraft","verifyDraft","commitRequestApproval","commitIdeaAcceptance","enqueue"]);
  assert.deepEqual(receipt,{queued:true,idea_id:idea.id,production_request_id:draft.id,job_status:"queued",publishing:false,requires_factory_approval:true});
});
test("wrong source, incomplete scene, ambiguous request or changed creative directives cannot queue",async()=>{
  for(const options of [
    {source:{...idea,fields:{...idea.fields,Studio_Production_Source:"idea"}}},
    {source:{...idea,fields:{...idea.fields,Studio_Production_Mode:"manual"}}},
    {verify:null},{existing:null},{existing:[draft,{id:id(6)}]},
    {existing:[draft],loaded:{...draft,fields:{...draft.fields,Idea_Candidate:[id(6)]}}},
    {verified:{...draft,fields:{...draft.fields,Production_Notes:"bad"}}}
  ]) {
    const {args,calls}=harness(options);
    await assert.rejects(()=>queueApprovedStoryFirst(args));
    assert.ok(!calls.includes("commitRequestApproval")&&!calls.includes("enqueue"),JSON.stringify(options));
  }
});
test("retry of committed exact storyboard never recreates or replaces media",async()=>{
  const accepted={...idea,fields:{...idea.fields,Candidate_Status:"Approved"}};
  const saved={...draft,fields:{...draft.fields,Production_Notes:approvedStoryHandoffNotes(notes)}};
  const {args,calls}=harness({source:accepted,existing:[draft],loaded:saved,job:{status:"claimed"}});
  const receipt=await queueApprovedStoryFirst(args);
  assert.equal(receipt.already_accepted,true);
  assert.equal(receipt.job_status,"claimed");
  assert.deepEqual(calls,["verifyStory","listRequests","loadRequest","readJob"]);
});
test("partial acceptance recovers without changing exact committed storyboard",async()=>{
  const saved={...draft,fields:{...draft.fields,Production_Notes:approvedStoryHandoffNotes(notes)}};
  const {args,calls}=harness({existing:[draft],loaded:saved});
  const receipt=await queueApprovedStoryFirst(args);
  assert.equal(receipt.already_accepted,true);
  assert.deepEqual(calls,["verifyStory","listRequests","loadRequest","readJob","commitIdeaAcceptance","enqueue"]);
});
test("existing unowned durable job cannot be revived or duplicated",async()=>{
  const {args,calls}=harness({existing:[draft],job:{status:"claimed"}});
  await assert.rejects(()=>queueApprovedStoryFirst(args),/reconciled/);
  assert.ok(!calls.includes("verifyDraft")&&!calls.includes("enqueue"));
});
test("Worker dedicated route is authorized, locked and sends only to governed queue",()=>{
  const root=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const route=root.slice(root.indexOf("if (storyboardHandoffMatch)"),root.indexOf("if (isIdeaProductionRequestRoute) {"));
  assert.match(route,/requirePermission\(authorization,"ideas_promote"\)/);
  assert.match(route,/requirePermission\(authorization,"production_configure"\)/);
  assert.match(route,/withOutputApprovalLock/);
  const code=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  const handler=code.slice(code.indexOf("export async function approveStoryFirstAutomaticHandoff("),code.indexOf("export async function getOrCreateProductionRequestForIdea("));
  assert.match(handler,/payload\.approve_storyboard!==true/);
  assert.match(handler,/verifiedStoryFirstProduction/);
  assert.match(handler,/ensureStoryFirstProductionMedia/);
  assert.match(handler,/readyProductionEnqueue/);
  assert.doesNotMatch(handler,/promoteProductionRequestViaI3I4|publishNow|scheduleReservation/);
});

test("browser capability requires the real storyboard flag and both route permissions",()=>{
  const root=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const cap=root.slice(root.indexOf('if (url.pathname === "/api/production-mode/capabilities")'),root.indexOf("if (dedicatedRoute)",root.indexOf('if (url.pathname === "/api/production-mode/capabilities")')));
  assert.match(cap,/storyboard_auto_handoff_enabled: storyFirstAutomaticHandoffEnabled\(env\) &&\s*authorization\.permissions\?\.ideas_promote === true && authorization\.permissions\?\.production_configure === true/);
  assert.match(cap,/request\.method !== "GET"/);
});


test("Approved without committed storyboard receipt cannot create or approve a new draft",async()=>{
  const accepted={...idea,fields:{...idea.fields,Candidate_Status:"Approved"}};
  for(const existing of [[],[draft]]){
    const {args,calls}=harness({source:accepted,existing});
    await assert.rejects(()=>queueApprovedStoryFirst(args),/missing its exact handoff receipt/);
    for(const action of ["createDraft","verifyDraft","commitRequestApproval","commitIdeaAcceptance","enqueue"])assert.ok(!calls.includes(action),action);
  }
});
test("Blocked prior queue is not falsely reported as accepted for processing or blindly revived",async()=>{
  const accepted={...idea,fields:{...idea.fields,Candidate_Status:"Approved"}};
  const saved={...draft,fields:{...draft.fields,Production_Notes:approvedStoryHandoffNotes(notes)}};
  const {args,calls}=harness({source:accepted,existing:[draft],loaded:saved,job:{status:"blocked"}});
  const receipt=await queueApprovedStoryFirst(args);
  assert.equal(receipt.already_accepted,true);
  assert.equal(receipt.queued,false);
  assert.equal(receipt.job_status,"blocked");
  assert.ok(!calls.includes("enqueue"));
});
test("Existing committed approval with absent queue is reconciled without creating a draft or rewriting approval",async()=>{
  const accepted={...idea,fields:{...idea.fields,Candidate_Status:"Approved"}};
  const saved={...draft,fields:{...draft.fields,Production_Notes:approvedStoryHandoffNotes(notes)}};
  const {args,calls}=harness({source:accepted,existing:[draft],loaded:saved});
  const receipt=await queueApprovedStoryFirst(args);
  assert.equal(receipt.queued,true);
  assert.equal(receipt.production_request_id,draft.id);
  assert.deepEqual(calls,["verifyStory","listRequests","loadRequest","readJob","enqueue"]);
});
test("Conflicting existing queue identity is not accepted",async()=>{
  const accepted={...idea,fields:{...idea.fields,Candidate_Status:"Approved"}};
  const saved={...draft,fields:{...draft.fields,Production_Notes:approvedStoryHandoffNotes(notes)}};
  const {args,calls}=harness({source:accepted,existing:[draft],loaded:saved,job:{status:"queued",production_request_id:id(99)}});
  await assert.rejects(()=>queueApprovedStoryFirst(args),/queue identity/);
  assert.ok(!calls.includes("enqueue"));
});
test("Read-only handoff GET checks canonical ownership and never commits or queues",()=>{
  const root=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const route=root.slice(root.indexOf("if (storyboardHandoffMatch)"),root.indexOf("if (isIdeaProductionRequestRoute) {"));
  assert.match(route,/request\.method==="GET"\)return await approveStoryFirstAutomaticHandoff/);
  assert.ok(route.indexOf("requirePermission")<route.indexOf('request.method==="GET"'));
  const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  const start=source.indexOf("export async function approveStoryFirstAutomaticHandoff(");
  const read=source.slice(source.indexOf('if(request.method==="GET")',start),source.indexOf("let payload;try",start));
  assert.match(read,/loadAuthorizedIdea/);
  assert.match(read,/listSupabaseOpenProductionRequestsForIdea/);
  assert.match(read,/loadAuthorizedProductionRequest/);
  assert.match(read,/readyProductionRead/);
  assert.match(read,/publishing:false/);
  assert.doesNotMatch(read,/readyProductionEnqueue|queueApprovedStoryFirst|method:"PATCH"|method:"POST"/);
});

test("Execute actual storyboard GET handler with canonical draft and queue: no undefined references or writes",async()=>{
  const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  const start=source.indexOf("export async function approveStoryFirstAutomaticHandoff(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:approveStoryFirstAutomaticHandoff__*/",start);
  assert.ok(start>=0&&end>start);
  const approvedIdea={...idea,fields:{...idea.fields,Candidate_Status:"Approved"}};
  const accepted={...draft,fields:{...draft.fields,Production_Notes:approvedStoryHandoffNotes(notes),Production_Request_ID:"PR-2639",Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Needs Plan",Studio_Variant_Status:"None"}};
  const job={idea_id:idea.id,profile_id:story.profile_id,production_request_id:draft.id,status:"retry_wait",stage:"planning",attempts:2};
  class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
  async function observe({requestRow=accepted,queue=job,requests=[{id:draft.id}]}={}){
    const calls=[];
    // Supply only the actual GET dependencies. Missing module symbols and any
    // attempt to invoke a mutation fail at runtime, rather than passing a regex.
    const handler=runInNewContext("("+source.slice(start,end).trim().replace(/^export /,"")+")",{
      storyFirstAutomaticHandoffEnabled:()=>true,HttpError,
      ideaRecordIdFromPath:()=>idea.id,
      loadAuthorizedIdea:async()=>{calls.push("idea");return approvedIdea;},
      f:(row,key)=>row?.fields?.[key],
      listSupabaseOpenProductionRequestsForIdea:async()=>{calls.push("requests");return requests;},
      loadAuthorizedProductionRequest:async()=>{calls.push("request");return requestRow;},
      firstLinkedRecordId:ids=>Array.isArray(ids)?ids[0]:null,
      readyProductionRead:async()=>{calls.push("queue");return queue;},
      hasStoryHandoffApproval,
      respond:(_request,_env,result)=>result,
    });
    const result=await handler({method:"GET"},{STUDIO_MEDIA:{}},{},{});
    return {result,calls};
  }
  const {result,calls}=await observe();
  assert.equal(result.production_request_id,draft.id);
  assert.equal(result.request_number,"PR-2639");
  assert.equal(result.approval_recorded,true);
  assert.equal(result.queue_status,"retry_wait");
  assert.equal(result.queue_stage,"planning");
  assert.equal(result.publishing,false);
  assert.deepEqual(calls,["idea","requests","request","queue"]);
  assert.equal((await observe({queue:null})).result.queue_status,null);
  for(const owners of [[],[id(99)],[idea.id,id(99)],idea.id]){
    await assert.rejects(()=>observe({requestRow:{...accepted,fields:{...accepted.fields,Idea_Candidate:owners}}}),/owner mismatch/);
  }
  await assert.rejects(()=>observe({queue:{...job,production_request_id:id(99)}}),/queue identity/);
  await assert.rejects(()=>observe({requests:[{id:draft.id},{id:id(99)}]}),/identity needs reconciliation/);
});
