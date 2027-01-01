import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("exact authorized recovery surface is write-gated and delegates only ordinary admission",()=>{
 const worker=read("./worker.js");
 const anchor=worker.indexOf("if(customerRecoveryRoute){");
 assert(anchor>worker.indexOf("const authorization = await resolveAuthorization(request, env);"));
 const route=worker.slice(anchor,worker.indexOf('if (url.pathname === "/api/production-mode/capabilities")',anchor));
 for(const expected of ["production_configure","assertWriteRequest(request,env)","loadAuthorizedProductionRequest","scopedAuthorizeProfile","target.reciprocal","publishing_authorized:false","enqueueStudioProductionJob(env,target.requestId,{resume:false})"])
  assert(route.includes(expected),expected);
 assert.doesNotMatch(route,/resume:\s*true|force:\s*true|publishNow\(|scheduleStudioPublishOutput\(/);
});
test("Judy escalations reuse existing exact inspection slots, not a new cron or broad query",()=>{
 const owner=read("./worker-functions-01.mjs");
 const func=owner.slice(owner.indexOf("export async function resumeStaleStudioProductionJobs("),owner.indexOf("/*__STUDIO_WORKER_END:resumeStaleStudioProductionJobs__*/"));
 assert.match(func,/classifyCustomerRecovery\(\{request:record,job,now/);
 assert.match(func,/recordCustomerRecoverySignals\(env\.STUDIO_MEDIA,customerSignals/);
 const qa=read("./quality-factory-handoff-cron.mjs");
 assert.match(qa,/\[2,7,32,37\]\.includes\(options\.minute\)/);
 assert.match(qa,/selectCustomerRecoveryTargets\(worklist\.cases,2,startedAt\)/);
 assert.match(qa,/retainedTargets=\[\.\.\.priority,\.\.\.regular\.filter\(r=>!priority\.some\(t=>t\.requestId===r\.requestId\)\)\]\.slice\(0,n\)/);
 assert.match(qa,/settleCustomerRecoverySignals\(activityBucket,\{targets:customerTargets,report,observations:fanoutObservations,governance\}/);
});
test("Factory, zero-output Pipeline and automatic Ideas share one optional on-demand recovery UI",()=>{
 const ui=read("../studio-web/assets/app-item4-1008.js"),factory=read("../studio-web/assets/factory-desk.js");
 assert.match(ui,/customerRecoveryButton\("outputs",r\.id\)/);
 assert.match(ui,/customerRecoveryButton\("production-requests",content\.production_request_record_id/);
 assert.match(ui,/customerRecoveryButton\("production-requests",r\.production_request_id\)/);
 assert.match(ui,/Repair & Retry/);assert.match(ui,/JSON\.stringify\(\{action:"request_recovery"\}\)/);
 assert.match(factory,/window\.StudioCustomerRecovery\.open\("outputs"/);
 const deploy=read("../../.github/workflows/deploy-cloudflare-pages-production.yml");
 assert(deploy.includes(String.raw`0\.6\.1259-customer-recovery-5787`));
 const workerDeploy=read("../../.github/workflows/deploy-cloudflare-worker-production.yml");
 assert.match(workerDeploy,/customer_recovery_authenticated_read_and_no_write_fence=PASS/);
});
