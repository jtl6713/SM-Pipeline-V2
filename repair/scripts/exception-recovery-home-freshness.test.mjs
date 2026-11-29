import test from "node:test";
import assert from "node:assert/strict";
import { assessHomeRefresh, verifyHomeOverviewGeneration, boundedHomeParityRecheck, homeParityVerified, assessFrozenHomeReadback } from "./exception-recovery-home-freshness.mjs";

const now=Date.parse("2026-11-04T05:00:00Z");
const complete=(at=now-20_000)=>({refresh:{
 status:"completed",snapshot_generation:"manual-proven",
 snapshot_at:at,component_status:{outputs:"completed",ideas:"completed"},
}});
const overview=()=>({ok:true,snapshot_generation:"manual-proven",snapshot_at:now-20_000,
 records:Array.from({length:4},(_,i)=>({profile_id:"rec"+String(i).padStart(14,"A"),
 approved_past_due:10,approved_missing_date:0,failed:2}))});
test("a complete and recent Home generation is re-usable",()=>{
 const a=assessHomeRefresh(complete(),now);
 assert.equal(a.status,"fresh");
 assert.equal(a.age_ms,20000);
 assert.equal(verifyHomeOverviewGeneration(overview(),a),true);
});
test("stale, partial or future generations fail the freshness gate",()=>{
 assert.equal(assessHomeRefresh(complete(now-130000),now).status,"needs_refresh");
 assert.equal(assessHomeRefresh(complete(now+3000),now).status,"needs_refresh");
 const x=complete();x.refresh.component_status.ideas="failed";
 assert.equal(assessHomeRefresh(x,now).status,"needs_refresh");
 assert.equal(assessHomeRefresh({refresh:{status:"refreshing"}},now).status,"building");
 assert.equal(assessHomeRefresh({refresh:{status:"cooling_down",retry_after_ms:4000}},now).status,"cooling_down");
 assert.equal(assessHomeRefresh({refresh:{status:"failed",error:"pool budget"}},now).status,"failed");
});
test("snapshot verification requires same generation, time and four complete profiles",()=>{
 const assessment=assessHomeRefresh(complete(),now);
 const o=overview();
 assert.equal(verifyHomeOverviewGeneration({...o,snapshot_at:now-10000},assessment),false);
 assert.equal(verifyHomeOverviewGeneration({...o,snapshot_generation:"stale"},assessment),false);
 assert.equal(verifyHomeOverviewGeneration({...o,records:o.records.slice(1)},assessment),false);
 assert.equal(verifyHomeOverviewGeneration({...o,records:[{},...o.records.slice(1)]},assessment),false);
 assert.equal(verifyHomeOverviewGeneration({...o,records:o.records.map(x=>({...x,approved_past_due:0}))},assessment),true);
});


function parityRound(generation, status = "counts_match_stable_generation", overrides = {}) {
  const at = now - 1000;
  return {
    home: {status:"fresh_complete_generation",generation,snapshot_at:at,profiles:4},
    counts: {http_status:200,status:"complete_census",source_rows:10509,
      home_snapshot_comparison:{status,snapshot_generation:generation,snapshot_at:new Date(at).toISOString()}},
    qa: {status:"complete",failed:{status:"matched"},approved_past_due:{status:"matched"}},
    ...overrides
  };
}

test("exact Home generation and timestamp are required even if counts agree",()=>{
  const a=parityRound("a");
  assert.equal(homeParityVerified(a.home,a.counts),true);
  assert.equal(homeParityVerified({...a.home,generation:"b"},a.counts),false);
  assert.equal(homeParityVerified({...a.home,snapshot_at:a.home.snapshot_at+1},a.counts),false);
  assert.equal(homeParityVerified(a.home,{...a.counts,http_status:503}),false);
});
test("stable first round does not trigger another scan",async()=>{
  const calls=[];
  const a=parityRound("a");
  const result=await boundedHomeParityRecheck(async force=>{calls.push(force);return a;});
  assert.deepEqual(calls,[false]);
  assert.equal(result.round,a);
  assert.equal(result.rounds.length,1);
});
for(const status of ["mismatch","generation_changed_during_census","snapshot_too_old"]){
  test("bounded new complete round after "+status,async()=>{
    const calls=[];
    const a=parityRound("a",status), b=parityRound("b");
    const result=await boundedHomeParityRecheck(async force=>{calls.push(force);return force?b:a;});
    assert.deepEqual(calls,[false,true]);
    assert.equal(result.round,b);
    assert.equal(result.rounds.length,2);
    assert.equal(result.rounds[0].comparison.status,status);
    assert.equal(homeParityVerified(result.round.home,result.round.counts),true);
  });
}
test("persistent disagreement is never tolerated or retried indefinitely",async()=>{
  const calls=[];
  const result=await boundedHomeParityRecheck(async force=>{
    calls.push(force);return parityRound(force?"b":"a","mismatch");
  });
  assert.deepEqual(calls,[false,true]);
  assert.equal(homeParityVerified(result.round.home,result.round.counts),false);
});
test("retry cannot pass by reusing the old generation",async()=>{
  const result=await boundedHomeParityRecheck(async force=>parityRound("a",force?"counts_match_stable_generation":"mismatch"));
  assert.equal(result.round.home.reason,"retry_did_not_build_new_generation");
  assert.equal(homeParityVerified(result.round.home,result.round.counts),false);
});
test("incomplete source or QA mismatch cannot trigger a parity retry",async()=>{
  for(const overrides of [
    {counts:{http_status:503,status:"unavailable"}},
    {qa:{status:"complete",failed:{status:"matched"},approved_past_due:{status:"mismatch"}}},
    {home:{status:"unavailable"}},
  ]){
    const calls=[];
    await boundedHomeParityRecheck(async force=>{calls.push(force);return parityRound("a","mismatch",overrides);});
    assert.deepEqual(calls,[false]);
  }
});
test("second-round independent QA failure is not masked by first-round success",async()=>{
  const result=await boundedHomeParityRecheck(async force=>force
    ?parityRound("b","counts_match_stable_generation",{qa:{status:"unavailable"}})
    :parityRound("a","mismatch"));
  assert.equal(result.round.qa.status,"unavailable");
  assert.equal(result.rounds[1].qa_status,"unavailable");
});

test("frozen audit cannot pass with different or absent observation identity",()=>{
 const a=parityRound("a");
 const home={...a.home,observation_id:"obs-x"};
 const counts={...a.counts,observation_id:"obs-x",observation_boundary:"supabase_frozen_mvcc",home_snapshot_comparison:{...a.counts.home_snapshot_comparison,exact_ids_verified:true}};
 assert.equal(homeParityVerified(home,counts),true);
 assert.equal(homeParityVerified(home,{...counts,observation_id:"obs-y"}),false);
 assert.equal(homeParityVerified(home,a.counts),false);
});

test("historical frozen generation remains verifiable after a newer complete live refresh",()=>{
 const a={...assessHomeRefresh(complete(),now),observation_id:"obs-x"};
 const live={...overview(),observation_id:"obs-x",read_source:"supabase"};
 const bound={complete:true,readSource:"supabase",schemaVersion:6,observation_id:"obs-x",generation:a.generation,at:a.snapshot_at,rows:live.records.map(x=>({...x,id:x.profile_id}))};
 assert.equal(assessFrozenHomeReadback(live,a,bound).status,"exact_live_generation");
 const newer={...live,snapshot_generation:"manual-newer",snapshot_at:a.snapshot_at+1000,observation_id:null,records:live.records.map(x=>({...x,approved_past_due:9}))};
 assert.equal(assessFrozenHomeReadback(newer,a,bound).status,"historical_generation_verified_live_superseded");
 for(const x of [{...newer,snapshot_at:a.snapshot_at-1000},{...newer,snapshot_generation:a.generation},{...newer,records:newer.records.slice(1)},{...newer,records:newer.records.map((r,i)=>i===0?{...r,profile_id:"recBBBBBBBBBBBBBB"}:r)}]){
   assert.equal(assessFrozenHomeReadback(x,a,bound).status,"unavailable");
 }
 assert.equal(assessFrozenHomeReadback(live,a,{...bound,observation_id:"other"}).status,"unavailable");
 assert.equal(assessFrozenHomeReadback({...live,records:live.records.map(x=>({...x,failed:3}))},a,bound).status,"unavailable");
});
test("frozen Home acceptance must explicitly prove exact IDs",()=>{
 const a=parityRound("a");
 const home={...a.home,observation_id:"obs-x"};
 const counts={...a.counts,observation_id:"obs-x",observation_boundary:"supabase_frozen_mvcc"};
 assert.equal(homeParityVerified(home,counts),false);
});
