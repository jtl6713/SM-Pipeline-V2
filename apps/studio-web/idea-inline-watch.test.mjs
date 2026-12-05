import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const start=app.indexOf("  const ideaRowWatchInFlight = new Set();");
const end=app.indexOf("  function ideaRowHtml(",start);
assert.ok(start>=0&&end>start);
const source=app.slice(start,end);
function fixture({reply,eligible=true,held=true,profile="recChicago"}={}) {
  let idea={id:"recIdea",candidate_photo_watch_eligible:eligible,candidate_media_editable:true,
    content_profile_links:[profile],candidate_media_watch:{enabled:false},is_on_hold:held,production_mode:held?"manual":"automatic"};
  const calls=[],messages=[],rows=[];
  const ctx={candidateMediaBusy:false,activeIdea:null,selectedProfileId:profile,
    candidateMediaUiAllowed:i=>i?.candidate_media_editable===true,
    ideaFromCache:id=>id===idea.id?idea:null,escapeHtml:String,dateValue:String,
    refreshIdeaListRow:r=>{idea=r;rows.push(r);},updateIdeaDrawer:()=>{},
    setIdeasAutonomousMessage:(m,k)=>messages.push({m,k}),
    api:async(path,opts)=>{const body=JSON.parse(opts.body);calls.push({path,method:opts.method,retries:opts.retries,body});return reply?reply(body,ctx,idea):{candidate_media_only:true,record:{...idea,candidate_media_watch:{enabled:body.candidate_media_watch}}};}};
  vm.createContext(ctx);vm.runInContext(source,ctx);
  return {ctx,calls,messages,rows,button:{disabled:false,textContent:"Listen for photos: Off"},get idea(){return idea;}};
}
for(const profile of ["recChicago","recLA","recMiami","recNYC"]) for(const held of [true,false]) test(profile+" held="+held+" inline scoped toggle",async()=>{
  const f=fixture({profile,held});
  assert.match(f.ctx.ideaInlineWatchHtml(f.idea),/aria-checked="false"/);
  await f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);
  assert.deepEqual(f.calls,[{path:"/api/ideas/recIdea",method:"PATCH",retries:0,body:{content_profile_id:profile,candidate_media_watch:true}}]);
  assert.equal(f.idea.is_on_hold,held);
  assert.equal(f.idea.candidate_media_watch.enabled,true);
  assert.match(f.ctx.ideaInlineWatchHtml(f.idea),/aria-checked="true"/);
  await f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);
  assert.equal(f.idea.candidate_media_watch.enabled,false);
});
test("ineligible, malformed receipt and stale profile fail closed",async()=>{
  const a=fixture({eligible:false});assert.equal(a.ctx.ideaInlineWatchHtml(a.idea),"");await a.ctx.toggleIdeaWatchFromRow("recIdea",a.button);assert.equal(a.calls.length,0);
  const b=fixture({reply:()=>({candidate_media_only:true,record:{id:"recWrong"}})});await b.ctx.toggleIdeaWatchFromRow("recIdea",b.button);assert.equal(b.idea.candidate_media_watch.enabled,false);assert.equal(b.messages[0].k,"error-text");
  const c=fixture({reply:(body,ctx,idea)=>{ctx.selectedProfileId="recOther";return {candidate_media_only:true,record:{...idea,candidate_media_watch:{enabled:true}}};}});await c.ctx.toggleIdeaWatchFromRow("recIdea",c.button);assert.equal(c.rows.length,0);assert.equal(c.messages.length,0);
});
test("duplicate clicks issue one mutation",async()=>{
  let resolve;const f=fixture({reply:()=>new Promise(r=>{resolve=r;})});
  const pending=f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);
  await f.ctx.toggleIdeaWatchFromRow("recIdea",{disabled:false});
  assert.equal(f.calls.length,1);
  resolve({candidate_media_only:true,record:{...f.idea,candidate_media_watch:{enabled:true}}});await pending;
});
test("scan evidence and failure shown, with escaped dates",()=>{
  const f=fixture();const html=f.ctx.ideaInlineWatchHtml({...f.idea,candidate_media_watch:{enabled:true,match_ids:["rec1","rec2"],last_scan_at:"2026-11-29",status:"matches"}});
  assert.match(html,/2 matching photos/);assert.match(html,/Last scan 2026-11-29/);
  assert.match(f.ctx.ideaInlineWatchHtml({...f.idea,candidate_media_watch:{status:"error"}}),/Last scan failed/);
});
