import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "assets/factory-desk.js"), "utf8");
const start = source.indexOf("  function factoryPendingGroupResumePayload(batch)");
const end = source.indexOf("  function renderCard(", start);
assert.ok(start >= 0 && end > start, "retry function is present");
const helperStart=source.indexOf("  function factoryGalleryRepairEligible(item)");
const helperEnd=source.indexOf("  function renderFactoryBatchActivity(batch)",helperStart);
assert.ok(helperStart>=0&&helperEnd>helperStart,"real repair classifier is present");
const code = source.slice(helperStart,helperEnd)+"\n"+source.slice(start, end);

function harness({ completedOpen, inspectedBatchKey, active, completed }) {
  const calls = [];
  const state = {
    batch: active, completedBatch: completed, completedOpen,
    inspectedBatchKey, submittingBatch: false,
  };
  const context = {
    state,
    fetchJson: async (url, options) => {
      calls.push({url, payload: JSON.parse(options.body)});
      const payload=JSON.parse(options.body);
      if(payload.action==="start_group")return {job_id:"group-pending",accepted:true,already_submitted:true,request_id:payload.request_id};
      return {job_id:"group-failed",accepted:true,message:"Retry started"};
    },
    setStatus: message => calls.push({message}),
    refreshFactoryBatchActivity: async () => {},
    updateFactoryBatchToolbar: () => {},
    renderFactoryBatchActivity: () => {},
  };
  const retry = vm.runInNewContext(code + "\nretryFactoryBatchFailures", context);
  return {retry,state,calls};
}

const pending = {job_id:"group-pending",request_id:"pending",group:true,can_retry:false};
const failed = {job_id:"group-failed",request_id:"failed",group:true,can_retry:true,failed_count:1};
test("Retry Failed uses the displayed selected completed batch, not active first row", async () => {
  const h = harness({completedOpen:true,inspectedBatchKey:"group-failed",
    active:{batches:[pending]},completed:{batches:[failed]}});
  await h.retry();
  assert.equal(h.calls.filter(x=>x.payload).length,1);
  assert.equal(h.calls.find(x=>x.payload).payload.request_id,"failed");
  assert.equal(h.calls.find(x=>x.payload).payload.action,"retry_group");
});

test("Retry Failed does not accidentally resubmit another batch", async () => {
  const h = harness({completedOpen:false,inspectedBatchKey:"group-pending",
    active:{batches:[pending,failed]},completed:{batches:[]}});
  await h.retry();
  assert.equal(h.calls.filter(x=>x.payload).length,0);
  assert.match(h.calls.find(x=>x.message).message,/Select the batch/);
});

test("Retry Failed with no explicit selection uses the visible first row", async () => {
  const h = harness({completedOpen:false,inspectedBatchKey:"",
    active:{batches:[failed,pending]},completed:{batches:[]}});
  await h.retry();
  assert.equal(h.calls.find(x=>x.payload).payload.request_id,"failed");
});


test("Resume Pending reuses the original accepted group and all its IDs", async () => {
  const original={job_id:"group-pending",request_id:"original-batch-123",group:true,can_retry:false,total:2,pending_count:1,items:[{id:"recApproved",status:"approved"},{id:"recPending",status:"queued"}]};
  const h=harness({completedOpen:false,inspectedBatchKey:"group-pending",active:{batches:[original,failed]},completed:{batches:[]}});
  await h.retry();
  const calls=h.calls.filter(x=>x.payload);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].payload,{action:"start_group",request_id:"original-batch-123",record_ids:["recApproved","recPending"]});
  assert.match(h.calls.find(x=>x.message)?.message,/Original batch resume accepted/);
  assert.equal(h.state.submittingBatch,false);
});


test("Repair & Retry sends the original mixed batch with repair-only scope",async()=>{
 const repair={...failed,items:[{id:"recRepair",output_id:10694,status:"failed",error:"Native gallery readiness count disagrees with verified final slides"},{id:"recOther",status:"failed",error:"Other failure"},{id:"recSuccess",status:"approved"}]};
 const h=harness({completedOpen:false,inspectedBatchKey:repair.job_id,active:{batches:[repair]},completed:{batches:[]}});
 await h.retry();
 const calls=h.calls.filter(x=>x.payload);
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].payload,{action:"retry_group",request_id:"failed",repair_only:true});
});
