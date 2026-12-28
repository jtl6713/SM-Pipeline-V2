import test from "node:test";
import assert from "node:assert/strict";
import {readyProductionCronJournal as journal} from "./ready-production-cron-journal.mjs";
const A="recAAAAAAAAAAAAAA",B="recBBBBBBBBBBBBBB",S="studio.ready-production.cron.1";
const utc=(n)=>new Date(1766980000000+n*1000).toISOString();
const run=(start,at,status="running",extra={})=>({schema:S,started_at:utc(start),updated_at:utc(at),status,stage:status==="completed"?"finished":"list",queue_only:true,...extra});
const done=(start,at,extra={})=>run(start,at,"completed",{selected:[A,B],claimed:1,results:[{idea_id:A,status:"awaiting_review",stage:"production_render_qa",error:"private"}],admission_deferrals:[{idea_id:B,reason:"global_capacity",private:"secret"}],selected_handoff_sla:{scope:"selected_queue_snapshots_only",selected:2,within_target:1,late:0,awaiting_entry_verification:0,deadline_passed_entry_unverified:0,unknown:1,jobs:[{idea_id:A,status:"within_target",secret:"private"},{idea_id:B,status:"unknown"}]},...extra});
test("new running cycle retains complete selected receipt without raw errors",()=>{
  const got=journal(done(0,5),run(60,61));assert.equal(got.status,"running");
  const r=got.last_selected_settlement;assert.equal(r.status,"completed");assert.deepEqual(r.selected,[A,B]);
  assert.equal(r.selected_handoff_sla.within_target,1);assert.equal(r.results.length,1);assert.equal(r.admission_deferrals.length,1);
  assert.doesNotMatch(JSON.stringify(r),/private|secret|last_selected_settlement/);
});
test("idle and failed turns preserve latest real selected receipt",()=>{
  let p=journal(null,done(0,5));p=journal(p,run(60,65,"completed",{selected:[],claimed:0,results:[],admission_deferrals:[]}));
  p=journal(p,run(120,121,"failed"));assert.equal(p.last_selected_settlement.started_at,utc(0));assert.equal(p.status,"failed");
  p=journal(p,done(180,185));assert.equal(p.last_selected_settlement.started_at,utc(180));
});
test("older overlapping completion can retain evidence without changing the live current heartbeat",()=>{
  let p=journal(null,run(60,65));p=journal(p,done(0,70));assert.equal(p.started_at,utc(60));assert.equal(p.updated_at,utc(65));assert.equal(p.last_selected_settlement.started_at,utc(0));
  assert.equal(journal(p,run(0,74)),null);
  p=journal(p,done(60,75));assert.equal(journal(p,done(0,80)),null);assert.equal(p.last_selected_settlement.started_at,utc(60));
});
test("invalid or contradictory selected receipts never become retained proof",()=>{
  for(const bad of [done(0,5,{selected:[A,A]}),done(0,5,{claimed:2}),done(0,5,{results:[{idea_id:B,status:"private invalid",stage:null}]}),done(5,0),done(0,5,{admission_deferrals:[{idea_id:"bad",reason:"global_capacity"}]})]){
    assert.equal(journal(bad,run(60,61)).last_selected_settlement,undefined);
  }
  const h=done(0,5);h.selected_handoff_sla.within_target=2;
  assert.equal(journal(h,run(60,61)).last_selected_settlement.selected_handoff_sla,undefined);
});
