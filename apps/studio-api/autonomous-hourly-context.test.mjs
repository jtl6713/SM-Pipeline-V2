import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { loadVerifiedAutonomousCityScores, mergeAutonomousHourProgress } from "./autonomous-produce.mjs";

const source = readFileSync(new URL("./worker-functions-06.mjs", import.meta.url), "utf8");
function extract(name) {
  const start = source.indexOf("export async function " + name + "(");
  const end = source.indexOf("/*__STUDIO_WORKER_END:" + name + "__*/", start);
  assert.ok(start >= 0 && end > start, name);
  return source.slice(start, end).replace("export async function", "async function");
}

test("hourly refill invokes actual city creation path with scheduled Worker context", async () => {
  const profile = { id: "la" };
  const ctx = { waitUntil() {} };
  const receipts = [];
  const calls = [];
  const scores = { la: { deficit: 1, ready_inventory_verified: true, pipeline_load: 999, estimated_ideas_needed: 1 } };
  const pick = { candidate_title: "A real hourly subject", content_type: "Video", media_asset_ids: [] };
  const globals = {
    AUTONOMOUS_IDEAS_PER_HOUR: 10, AUTONOMOUS_SCHEDULED_TARGET: 1000,
    AUTONOMOUS_OPEN_IDEAS_CAP: 100, AUTONOMOUS_SCHEDULED_SKIP_ABOVE: 1009,
    STUDIO_IDEA_PROFILE_TABLE_ID: "profiles",
    autonomousIdeasForOutputDeficit: d => Math.ceil(d / 5),
    airtableFetch: async () => profile, mapOperationsProfile: x => x,
    studioSaveAutonomousLastRun: async (_env, payload) => { receipts.push(payload); return payload; },
    harvestAutonomousLibraryCatalog: async () => [],
    planAutonomousHourIdeas: () => [pick],
    f: () => "Los Angeles",
    autonomousCanonicalContentType: x => x,
    createAutonomousIdea: async (_env, p, subject, actualContext) => {
      calls.push({ p, subject, actualContext });
      return { id: "persisted-idea-fixture" };
    },
    countAutonomousOpenIdeas: async () => 41,
    autonomousOpenIdeasRoom: n => 100 - n,
    autonomousOpenIdeasAtCap: n => n >= 100,
    studioLoadAutonomousRefillScores: async () => ({ source: "live", scores }),
    loadVerifiedAutonomousCityScores,
    autonomousProfilesNeedingRefill: p => p,
    autonomousRefillProfilesStillOpen: (p, _scores, last) => last?.ideas_by_profile?.la ? [] : p,
    pickAutonomousRefillProfile: p => p[0],
    autonomousProfileHarvestOrder: p => p,
    autonomousOpenIdeasCreateBudget: (n, c) => 100 - n - c,
    autonomousProfileHourOpen: () => true,
    readProductionPressure: async (_env, id) => {
      assert.equal(id, profile.id);
      return { defer: false, reason: "observe_only" };
    },
    console: { warn() {}, info() {} },
  };
  const fill = runInNewContext(extract("fillAutonomousCityIdeas") + "\n" +
    extract("fillAutonomousScheduledHour") + "\nfillAutonomousScheduledHour;", globals);
  const result = await fill({}, {}, {
    ctx, chicago: { date: "2026-12-07", hour: 9 }, slot: "fixture-slot", last: {}, profiles: [profile],
  });
  assert.equal(result.created_count, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].actualContext, ctx);
  assert.equal(calls[0].p, profile);
  assert.ok(receipts.some(r => r.idea_id === "persisted-idea-fixture"));
  assert.equal(result.last.status, "producing");
  assert.equal(result.last.skip_reason, null);
  assert.equal(result.terminal, true);
});

test("scheduled Worker entry point forwards its execution context into hourly refill", () => {
  assert.match(extract("executeStudioAutonomousProduce"),
    /fillAutonomousScheduledHour\(env, authorization, \{\s*ctx,\s*chicago,/);
});


test("a missing city is retried independently without suppressing a verified deficit", async () => {
  const profiles = [{id:"la"},{id:"mia"},{id:"nyc"}];
  const score = {ready_inventory_verified:true, pipeline_load:999, needed:true};
  const calls = [];
  const result = await loadVerifiedAutonomousCityScores(async (rows, opts) => {
    calls.push({ids:rows.map(p=>p.id),opts});
    if (rows.length===3) return {source:"snapshot",scores:{la:score}};
    if (rows[0].id==="mia") return {source:"live",scores:{mia:score}};
    return {source:"stale_snapshot",scores:{nyc:score}};
  }, profiles, 1000);
  assert.deepEqual(Object.keys(result.scores), ["la","mia"]);
  assert.deepEqual(result.unavailable, ["nyc"]);
  assert.equal(calls.length,3);
  assert.equal(calls[1].opts.requireLive,true);
  assert.equal(calls[2].opts.refresh,true);
});


test("unavailable city cannot create or mark the hour complete while verified city is at target", async () => {
  const profiles=[{id:"la"},{id:"mia"}];
  const receipts=[];
  const fill=runInNewContext(extract("fillAutonomousScheduledHour")+"\nfillAutonomousScheduledHour;", {
    AUTONOMOUS_SCHEDULED_TARGET:1000, countAutonomousOpenIdeas:async()=>41,
    autonomousOpenIdeasRoom:n=>100-n,autonomousOpenIdeasAtCap:()=>false,
    loadVerifiedAutonomousCityScores,studioLoadAutonomousRefillScores:async(_env,rows)=>({source:"live",scores:rows.some(p=>p.id==="la")?{la:{ready_inventory_verified:true,pipeline_load:1000,estimated_ideas_needed:0}}:{}}),
    studioSaveAutonomousLastRun:async(_env,payload)=>{receipts.push(payload);return payload;},console:{warn(){}}
  });
  const result=await fill({}, {}, {chicago:{date:"2026-12-07",hour:10},slot:"test",last:{},profiles});
  assert.equal(result.terminal,false);
  assert.equal(result.created_count,0);
  assert.equal(receipts[0].status,"failed");
  assert.equal(receipts[0].skip_reason,"profile_inventory_unavailable");
  assert.deepEqual(receipts[0].unavailable,["mia"]);
});


test("hourly failure preserves the persisted Idea ID and counts a failed attachment only once", async () => {
  const receipts=[]; let inserts=0, attachCalls=0, draftCalls=0;
  const city=runInNewContext(extract("fillAutonomousCityIdeas")+"\nfillAutonomousCityIdeas;", {
    AUTONOMOUS_SCHEDULED_TARGET:1000,AUTONOMOUS_IDEAS_PER_HOUR:10,AUTONOMOUS_OPEN_IDEAS_CAP:100,
    AUTONOMOUS_SCHEDULED_SKIP_ABOVE:1009,STUDIO_IDEA_PROFILE_TABLE_ID:"profiles",
    PHASE6_DEFAULT_VOICE_ID:"default",AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID:"music",AUTONOMOUS_STANDARD_PLATFORMS:[],
    autonomousIdeasForOutputDeficit:()=>1,airtableFetch:async()=>({id:"la"}),mapOperationsProfile:x=>x,
    studioSaveAutonomousLastRun:async(_env,payload)=>{receipts.push(payload);return payload;},
    harvestAutonomousLibraryCatalog:async()=>[],planAutonomousHourIdeas:()=>[{candidate_title:"one",content_type:"Carousel",media_asset_ids:["asset"]}],
    f:()=>"LA",autonomousCanonicalContentType:x=>x,createAutonomousIdea:async()=>{inserts++;return {id:"persisted-one"};},
    productionRequestDefaultsFromIdea:()=>({}),resolveAutonomousNarrationVoice:()=>({}),pickAutonomousMusicAssetId:()=>null,
    cleanProductionRequestPayload:async x=>x,existingDraftForIdea:async()=>null,
    createDraftForIdea:async()=>{draftCalls++;return {id:"draft-one"};},
    attachItem4LibraryAssetIds:async()=>{attachCalls++;throw new TypeError("fixture");},
    console:{warn(){}}
  });
  const result=await city({}, {},{chicago:{date:"2026-12-07",hour:10},slot:"slot",profileId:"la",counts:{},skips:{},refillScores:{la:{deficit:1}},createBudget:1});
  assert.equal(inserts,1);assert.equal(draftCalls,1);assert.equal(attachCalls,3);
  assert.equal(result.created_count,1);assert.equal(result.counts.la,1);
  assert.equal(result.last.status,"failed");
  assert.equal(result.last.hour_profile_failures.la.unresolved,1);
  assert.equal(result.last.hour_creation_receipts.la[0],"persisted-one");
  assert.ok(receipts.some(r=>r.hour_creation_receipts?.la?.includes("persisted-one")));
});

test("same-hour production resume preserves exact city receipts and resets them next hour",()=>{
  const prior={slot:"one",hour_creation_receipts:{la:["one"]},hour_profile_failures:{la:{attempts:3,unresolved:1}}};
  const more=mergeAutonomousHourProgress(prior,{slot:"one",hour_creation_receipts:{la:["one","two"],mia:["three"]}});
  assert.deepEqual(more.hour_creation_receipts,{la:["one","two"],mia:["three"]});
  const resumed=mergeAutonomousHourProgress(more,{slot:null,status:"resuming"});
  assert.deepEqual(resumed.hour_creation_receipts,more.hour_creation_receipts);
  assert.deepEqual(resumed.hour_profile_failures,prior.hour_profile_failures);
  assert.equal(mergeAutonomousHourProgress(resumed,{slot:"two"}).hour_creation_receipts,undefined);
});
