import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const worker = fs.readFileSync(new URL("../studio-api/worker-functions-03.mjs", import.meta.url), "utf8");
const fn = (name, next) => source.slice(source.indexOf(name), source.indexOf(next, source.indexOf(name)));
const mix = fn("function creativeMixInProgress(", "function phase6UpdateSaveState(");
const context = vm.createContext({creativeSimpleVideoKind:()=> "story",phase6OutputHasVideoFinal:()=>false});
vm.runInContext(mix,context);
const inProgress=(handoff,output)=>context.creativeMixInProgress(handoff,output);
test("11399: failed render is not an active mix, even with stale active handoff",()=>{
  assert.equal(inProgress({active:true,overall_status:"active"},{render_status:"Failed",output_status:"In Production"}),false);
  assert.equal(inProgress({active:true,overall_status:"error",handoff_state:"render_failed"},{render_status:"Failed",output_status:"In Production"}),false);
});
test("queued/current render remains fenced, even with an old error",()=>{
  for(const status of ["Ready for Render","Rendering","Waiting in Render Queue"]) {
    assert.equal(inProgress({overall_status:"error"},{render_status:status,output_status:"In Production"}),true);
  }
});
test("review click acknowledges before quiet save and starts continuation before list refresh",()=>{
  const handler=fn("async function reviewActiveCreative(", "function pipelineApprovedExceptionKind(");
  assert.ok(handler.indexOf('rerender.textContent = "Starting render…"') < handler.indexOf('await saveActiveCreative'));
  assert.match(handler,/keepBusy: true/);
  assert.ok(handler.indexOf('continueCreativeHandoff(result)') < handler.indexOf('await loadOutputs()'));
  assert.match(source,/step\.record\?\.id === outputId/);
  assert.match(source,/creativeEditorDirty \? "Save & remix" : "Retry render"/);
});
test("old final upload error cannot make a fresh queued revision look terminal",()=>{
  const start=worker.indexOf("const rawFinalError =");
  const end=worker.indexOf("const currentFinal =",start);
  const code=worker.slice(start,end);
  const error=(renderStatus,currentRender)=>vm.runInNewContext(code+"\nfinalError",{renderStatus,currentRender,f:()=>"old failed attempt",record:{}});
  assert.equal(error("Ready for Render",false),null);
  assert.equal(error("Waiting in Render Queue",false),null);
  assert.equal(error("Rendering",false),null);
  assert.equal(error("Rendering",true),"old failed attempt");
  assert.equal(error("Failed",true),"old failed attempt");
});
