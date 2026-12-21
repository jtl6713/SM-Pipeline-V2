import test from "node:test";
import assert from "node:assert/strict";
import {auditHomeInventoryZeros,inspectHomeInventorySnapshot} from "./home-inventory-zero-parity.mjs";
const zero={id:"recgtK8Z7eNADNtVy",name:"New York",approved_unpublished:0,ready_by_platform:{Facebook:0,Instagram:0,TikTok:0,YouTube:0}};
const uuid="63c2e81b-0cd1-423d-a033-11366e69bdee";
test("all-zero NYC with approved witness is investigated",async()=>{
  const result=await auditHomeInventoryZeros([zero],async path=>path.startsWith("content_profiles?")?[{id:uuid}]:[{airtable_record_id:"recWitness0000001",platform:"Instagram"}]);
  assert.equal(result.status,"suspected_mismatch");
  assert.equal(result.findings[0].signature,"QA-HOME-PROFILE-ZERO");
  assert.equal(result.findings[0].profile_id,zero.id);
});
test("verified genuinely empty profile is allowed",async()=>{
  const result=await auditHomeInventoryZeros([zero],async path=>path.startsWith("content_profiles?")?[{id:uuid}]:[]);
  assert.equal(result.status,"no_zero_witness");
  assert.deepEqual(result.findings,[]);
});
test("failed or malformed witness never certifies zero",async()=>{
  await assert.rejects(auditHomeInventoryZeros([zero],async path=>path.startsWith("content_profiles?")?[{id:uuid}]:{}),/incomplete/);
  await assert.rejects(auditHomeInventoryZeros([zero],async()=>[]),/resolution incomplete/);
});
test("nonzero profiles incur no additional source probe",async()=>{
  const result=await auditHomeInventoryZeros([{...zero,approved_unpublished:1}],async()=>{throw Error("unexpected query")});
  assert.equal(result.status,"no_zero_witness");
});

import {listSupabaseOverviewPack,supabaseRestAll} from "./supabase-pipeline-reads.mjs";
const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"sb_secret_test"};
test("overview refuses partial profile resolution before scanning outputs",async()=>{
  const original=globalThis.fetch;
  let outputReads=0;
  globalThis.fetch=async url=>{
    if(!String(url).includes("/content_profiles?"))outputReads++;
    return {ok:true,async text(){return String(url).includes(zero.id)?"[]":JSON.stringify([{id:uuid}]);}};
  };
  try {
    await assert.rejects(listSupabaseOverviewPack(env,{profileAirtableIds:["recT2rbKX3MF7cVFU",zero.id],includeIdeas:false}),/profile resolution incomplete/);
    assert.equal(outputReads,0);
  } finally {globalThis.fetch=original;}
});
test("strict overview pagination rejects malformed successful payloads",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,async text(){return "{}";}});
  try {
    await assert.rejects(supabaseRestAll(env,"platform_outputs?select=airtable_record_id",{requireArray:true}),/page is not an array/);
  } finally {globalThis.fetch=original;}
});

const snap={complete:true,schemaVersion:6,readSource:"supabase",generation:"test-generation",at:1700000000000,rows:[zero]};
test("scheduled read-only QA receipt identifies exact suspect generation and positive witness",async()=>{
  const receipt=await inspectHomeInventorySnapshot(snap,async path=>path.startsWith("content_profiles?")?[{id:uuid}]:[{airtable_record_id:"recWitness0000001",platform:"Instagram"}]);
  assert.equal(receipt.status,"suspected_mismatch");
  assert.equal(receipt.snapshot_generation,"test-generation");
  assert.equal(receipt.checked_profiles,1);
  assert.equal(receipt.findings[0].profile_id,zero.id);
});
test("missing incomplete malformed and duplicate snapshot is unavailable, not healthy",async()=>{
  for(const bad of [null,{...snap,complete:false},{...snap,rows:[zero,zero]},{...snap,rows:[{...zero,approved_unpublished:2}]},{...snap,rows:[{...zero,ready_by_platform:{Facebook:0}}]}]){
    const receipt=await inspectHomeInventorySnapshot(bad,async()=>{throw Error("must not read");});
    assert.equal(receipt.status,"unavailable");
    assert.equal(receipt.checked_profiles,0);
  }
});
test("scheduled receipt reports witness query failures without aborting other QA",async()=>{
  const receipt=await inspectHomeInventorySnapshot(snap,async()=>{throw Error("source timeout");});
  assert.equal(receipt.status,"unavailable");
  assert.match(receipt.reason,/source timeout/);
});
test("healthy nonzero snapshot avoids extra Supabase reads and does not claim exact parity",async()=>{
  const receipt=await inspectHomeInventorySnapshot({...snap,rows:[{...zero,approved_unpublished:1,ready_by_platform:{...zero.ready_by_platform,Facebook:1}}]},async()=>{throw Error("must not read");});
  assert.equal(receipt.status,"no_zero_witness");
  assert.equal(receipt.checked_profiles,1);
});
import {readFileSync} from "node:fs";
test("guarded scheduled Quality lease invokes Home witness without a dashboard request",()=>{
  const worker=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const i=worker.indexOf('if(lane==="quality"){');
  assert.ok(i>0);
  const block=worker.slice(i,i+1800);
  assert.match(block,/await runHomeInventoryQualityAudit\(env\)/);
  assert.match(block,/QA-HOME-PROFILE-ZERO scheduled/);
  assert.match(block,/studioRecoverEmptyPlatformOutputCron/);
  const adapter=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const j=adapter.indexOf("export async function runHomeInventoryQualityAudit");
  assert.ok(j>0);
  assert.match(adapter.slice(j,j+1000),/readStudioProfilesOverviewSnapshotFromR2/);
  assert.match(adapter.slice(j,j+1000),/AbortSignal.timeout\(3000\)/);
});

test("Home identity resolution uses one bounded query before independent scans",async()=>{
  const original=globalThis.fetch;
  const chi="recT2rbKX3MF7cVFU",chiUuid="3d0d5221-9e53-4513-972c-67b70963a97d";
  const profileUrls=[],outputUrls=[];
  globalThis.fetch=async url=>{
    const value=String(url);
    if(value.includes("/content_profiles?"))profileUrls.push(value);
    if(value.includes("/platform_outputs?"))outputUrls.push(value);
    const rows=value.includes("/content_profiles?")?[{id:uuid,airtable_record_id:zero.id},{id:chiUuid,airtable_record_id:chi}]:[];
    return {ok:true,async text(){return JSON.stringify(rows);}};
  };
  try {
    const result=await listSupabaseOverviewPack(env,{profileAirtableIds:[chi,zero.id],includeIdeas:false});
    assert.equal(result.profilesMissing,false);
    assert.equal(profileUrls.length,1);
    assert.match(profileUrls[0],/airtable_record_id=in\.\(recT2rbKX3MF7cVFU,recgtK8Z7eNADNtVy\)/);
    assert.match(profileUrls[0],/limit=3/);
    assert.equal(outputUrls.length,2);
    assert.ok(outputUrls.some(url=>url.includes(chiUuid)));
    assert.ok(outputUrls.some(url=>url.includes(uuid)));
  } finally {globalThis.fetch=original;}
});
test("batched Home identity lookup fails closed on duplicate or unexpected profiles",async()=>{
  const original=globalThis.fetch;
  const chi="recT2rbKX3MF7cVFU",chiUuid="3d0d5221-9e53-4513-972c-67b70963a97d";
  try {
    for(const rows of [
      [{id:uuid,airtable_record_id:zero.id},{id:chiUuid,airtable_record_id:zero.id}],
      [{id:uuid,airtable_record_id:zero.id},{id:uuid,airtable_record_id:chi}],
      [{id:uuid,airtable_record_id:zero.id},{id:chiUuid,airtable_record_id:"unexpected"}],
      [{id:uuid,airtable_record_id:zero.id}],
      {},
    ]){
      let reads=0;
      globalThis.fetch=async url=>{
        reads++;
        assert.match(String(url),/content_profiles/);
        return {ok:true,async text(){return JSON.stringify(rows);}};
      };
      await assert.rejects(listSupabaseOverviewPack(env,{profileAirtableIds:[chi,zero.id],includeIdeas:false}),/profile resolution incomplete/);
      assert.equal(reads,1);
    }
  } finally {globalThis.fetch=original;}
});

import {recordScheduledHomeInventoryAudit,SCHEDULED_HOME_QA_RECEIPT_KEY} from "./home-inventory-zero-parity.mjs";
test("natural Quality receipt is bounded, generation-specific and cannot be overwritten by an older tick",async()=>{
  let value=null,etag=0;
  const bucket={
    async get(key){assert.equal(key,SCHEDULED_HOME_QA_RECEIPT_KEY);return value?{etag:String(etag),json:async()=>JSON.parse(value)}:null;},
    async put(key,next,opts){assert.equal(key,SCHEDULED_HOME_QA_RECEIPT_KEY);assert.ok(opts.onlyIf);value=next;etag++;return {etag};},
  };
  const receipt=await inspectHomeInventorySnapshot(snap,async path=>path.startsWith("content_profiles?")?[{id:uuid}]:[{airtable_record_id:"recWitness0000001",platform:"Instagram"}]);
  assert.equal((await recordScheduledHomeInventoryAudit(bucket,receipt,1700000001000)).status,"recorded");
  const proof=JSON.parse(value);
  assert.equal(proof.origin,"natural_quality_schedule");
  assert.equal(proof.snapshot_generation,"test-generation");
  assert.equal(proof.findings.length,1);
  assert.equal((await recordScheduledHomeInventoryAudit(bucket,{...receipt,status:"unavailable"},1700000000000)).status,"superseded");
  assert.deepEqual(JSON.parse(value),proof);
  const worker=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const i=worker.indexOf('if(lane==="quality"){');
  assert.match(worker.slice(i,i+1800),/await recordScheduledHomeInventoryAudit\(env.STUDIO_MEDIA,homeInventory,scheduledAt\)/);
});
test("Home reads bounded pages using only the lean computed error projection",async()=>{
  const original=globalThis.fetch, pageCalls=[];
  globalThis.fetch=async (url,init)=>{
    const p=new URL(String(url));
    if(p.pathname.endsWith("/content_profiles"))return {ok:true,text:async()=>JSON.stringify([{id:uuid,airtable_record_id:zero.id}])};
    if(p.pathname.endsWith("/platform_outputs")){
      pageCalls.push(p);
      assert.equal(p.searchParams.get("limit"),"250");
      assert.ok(p.searchParams.get("select").split(",").includes("error_messages:studio_home_dashboard_error_messages"));
      assert.ok(!p.searchParams.get("select").split(",").includes("error_messages"));
      const rows=Number(p.searchParams.get("offset"))===0?Array.from({length:250},(_,i)=>({airtable_record_id:"rec"+String(i).padStart(14,"0"),content_profile_id:uuid,platform:"Facebook",output_status:"Approved for Publishing"})):[];
      return {ok:true,text:async()=>JSON.stringify(rows)};
    }
    return {ok:true,text:async()=>"[]"};
  };
  try{
    const pack=await listSupabaseOverviewPack(env,{profileAirtableIds:[zero.id],includeIdeas:false});
    assert.equal(pack.output_count,250);
    assert.deepEqual(pageCalls.map(p=>p.searchParams.get("offset")),["0","250"]);
  }finally{globalThis.fetch=original;}
});
