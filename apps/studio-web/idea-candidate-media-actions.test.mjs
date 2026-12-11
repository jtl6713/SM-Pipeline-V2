import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// Execute the actual shipped save handler, not a rewritten copy. Network is
// stubbed intentionally; this does not replace protected live browser testing.
const app=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const start=app.indexOf("async function saveCandidateMediaChange(");
const end=app.indexOf('$("ideaLibraryContinueButton")?.addEventListener',start);
assert.ok(start>=0 && end>start,"candidate media save handler missing");
const sharedStart=app.indexOf("function sameOrderedIdeaMedia(");
const sharedEnd=app.indexOf("async function saveManagedIdeaIdentity(",sharedStart);
assert.ok(sharedStart>=0 && sharedEnd>sharedStart,"shared candidate media persistence missing");
const handler=app.slice(sharedStart,sharedEnd)+"\n"+app.slice(start,end);

function fixture({profile="recChicago",mode="manual",held=true,reply}={}) {
  const idea={id:"recIdea",content_profile_links:[profile],production_mode:mode,
    production_source:"idea",is_on_hold:held,candidate_media_editable:true,
    library_asset_ids:["recOld"],candidate_media_watch:{enabled:false}};
  const calls=[],messages=[],updates=[],rows=[];
  const watch={disabled:false};
  const ctx={activeIdea:idea,selectedProfileId:profile,candidateMediaBusy:false,ideaRowWatchInFlight:new Set(),
    ideaLibraryPickerItems:[],ideaAssignedMediaMetadata:new Map(),ideaAssignedDraftAssets:[],
    candidateMediaUiAllowed:i=>i?.candidate_media_editable===true,
    syncIdeaLibraryContinue:()=>{},
    samePlatformList:(a,b)=>a.length===b.length && a.every(x=>b.includes(x)),
    updateIdeaDrawer:r=>{updates.push(r);ctx.activeIdea=r;},
    refreshIdeaListRow:r=>rows.push(r),
    setManageMessage:(message,kind)=>messages.push({message,kind}),
    $:id=>id==="watchIdeaPhotosButton"?watch:null,
    api:async (path,options)=>{
      const body=JSON.parse(options.body);
      calls.push({path,method:options.method,retries:options.retries,body});
      if(reply)return reply(body,ctx,idea);
      return {candidate_media_only:true,record:{...idea,
        ...(body.candidate_media_selection?{library_asset_ids:body.candidate_media_selection}:{}),
        ...(typeof body.candidate_media_watch==="boolean"?{candidate_media_watch:{enabled:body.candidate_media_watch}}:{})}};
    }};
  vm.createContext(ctx);vm.runInContext(handler,ctx);
  return {idea,ctx,calls,messages,updates,rows,watch};
}

for(const profile of ["recChicago","recLA","recMiami","recNYC"]) {
  for(const [mode,held] of [["manual",true],["automatic",false]]) {
    test(profile+" "+mode+" candidate selection uses exact candidate-only PATCH",async()=>{
      const f=fixture({profile,mode,held});
      await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_selection:["recNew"],expected_media_ids:["recOld"]},"Saved");
      assert.deepEqual(f.calls,[{path:"/api/ideas/recIdea",method:"PATCH",retries:0,
        body:{candidate_media_selection:["recNew"],expected_media_ids:["recOld"],content_profile_id:profile}}]);
      assert.equal(f.updates.length,1);
      assert.equal(f.rows.length,1);
      assert.deepEqual(f.updates[0].library_asset_ids,["recNew"]);
      assert.equal(f.updates[0].production_mode,mode);
      assert.equal(f.updates[0].is_on_hold,held);
      assert.deepEqual(f.messages,[{message:"Saved",kind:"success"}]);
      assert.equal(f.ctx.candidateMediaBusy,false);
    });
  }
}
test("empty selection is an explicit save, never a promotion",async()=>{
  const f=fixture();
  await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_selection:[],expected_media_ids:["recOld"]},"Cleared");
  assert.deepEqual(f.calls[0].body.candidate_media_selection,[]);
  assert.deepEqual(f.updates[0].library_asset_ids,[]);
});
test("wrong candidate, absent candidate-only receipt, and selection mismatch fail closed",async()=>{
  for(const reply of [
    (body,ctx,idea)=>({candidate_media_only:true,record:{...idea,id:"recOther"}}),
    (body,ctx,idea)=>({record:{...idea,library_asset_ids:["recNew"]}}),
    (body,ctx,idea)=>({candidate_media_only:true,record:idea})
  ]) {
    const f=fixture({reply});
    await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_selection:["recNew"],expected_media_ids:["recOld"]},"Saved");
    assert.equal(f.updates.length,0);
    assert.equal(f.rows.length,0);
    assert.equal(f.messages.length,1);
    assert.equal(f.messages[0].kind,"error-text");
    assert.equal(f.ctx.candidateMediaBusy,false);
  }
});
test("transport failure is shown; no success or duplicate request",async()=>{
  const f=fixture({reply:()=>{throw Error("Reload to retry");}});
  await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_selection:["recNew"],expected_media_ids:["recOld"]},"Saved");
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.messages,[{message:"Reload to retry",kind:"error-text"}]);
  assert.equal(f.updates.length,0);
});
test("a duplicate click during an outstanding save is ignored",async()=>{
  let resolve;
  const f=fixture({reply:()=>new Promise(r=>{resolve=r;})});
  const fields={candidate_media_selection:["recNew"],expected_media_ids:["recOld"]};
  const pending=f.ctx.saveCandidateMediaChange(f.idea,fields,"Saved");
  await f.ctx.saveCandidateMediaChange(f.idea,fields,"Saved");
  assert.equal(f.calls.length,1);
  resolve({candidate_media_only:true,record:{...f.idea,library_asset_ids:["recNew"]}});
  await pending;
  assert.equal(f.ctx.candidateMediaBusy,false);
});
test("a response after switching profile never overwrites the active drawer",async()=>{
  const f=fixture({reply:(body,ctx,idea)=>{
    ctx.selectedProfileId="recOtherProfile";
    ctx.activeIdea={...idea,id:"recOtherIdea"};
    return {candidate_media_only:true,record:{...idea,library_asset_ids:["recNew"]}};
  }});
  await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_selection:["recNew"],expected_media_ids:["recOld"]},"Saved");
  assert.equal(f.updates.length,0);
  assert.equal(f.rows.length,0);
  assert.equal(f.messages.length,0);
  assert.equal(f.ctx.activeIdea.id,"recOtherIdea");
});
test("watch enable and disable use the same candidate-only PATCH, without promotion",async()=>{
  const f=fixture();
  await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_watch:true},"Listening");
  await f.ctx.saveCandidateMediaChange(f.ctx.activeIdea,{candidate_media_watch:false},"Stopped");
  assert.deepEqual(f.calls.map(c=>c.body),[
    {candidate_media_watch:true,content_profile_id:"recChicago"},
    {candidate_media_watch:false,content_profile_id:"recChicago"}]);
  assert.deepEqual(f.updates.map(r=>r.candidate_media_watch.enabled),[true,false]);
  assert.equal(f.updates.every(r=>r.is_on_hold && r.production_mode==="manual"),true);
});
test("ineligible candidates never issue a mutation",async()=>{
  const f=fixture();
  f.idea.candidate_media_editable=false;
  await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_watch:true},"Listening");
  assert.equal(f.calls.length,0);
});


test("#4090 actual queued description shows next automatic retry and persisted prepared photo count",()=>{
 const start=app.indexOf("function selectedVoQueueDescription("),end=app.indexOf("function automaticSelectedVoEligible(",start);
 assert.ok(start>=0&&end>start);
 const ctx={formatStudioDateTime:stamp=>stamp};
 vm.createContext(ctx);vm.runInContext(app.slice(start,end),ctx);
 const now=Date.parse("2026-12-06T00:00:00Z");
 const pending={status:"queued",reason:"service_retry",queued_at:"2026-12-05T23:58:00Z",last_attempt_at:"2026-12-05T23:59:00Z",next_attempt_at:"2026-12-06T00:01:00Z",prepared_count:5};
 const queued=ctx.selectedVoQueueDescription({selected_vo_pending:pending},now);
 assert.match(queued,/Automatic production service retry/);
 assert.match(queued,/5 prepared photos saved/);
 assert.match(queued,/Next automatic retry 2026-12-06T00:01:00Z/);
 const blocked=ctx.selectedVoQueueDescription({selected_vo_pending:{...pending,status:"blocked",reason:"service_recovery_exhausted",admission_detail:"broker_timeout"}},now);
 assert.match(blocked,/technical attention needed/);
 assert.doesNotMatch(blocked,/Next automatic retry/);
 assert.match(app,/Technical recovery is needed; changing your photos is not required/);
});

test("manual candidate selection preserves a mixed photo and clip order",async()=>{
  const f=fixture();
  const selection=["recPhoto","recClip"];
  await f.ctx.saveCandidateMediaChange(f.idea,{candidate_media_selection:selection,expected_media_ids:["recOld"]},"Saved");
  assert.deepEqual(f.calls[0].body.candidate_media_selection,selection);
  assert.deepEqual(f.updates[0].library_asset_ids,selection);
});
