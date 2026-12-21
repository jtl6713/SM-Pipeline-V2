import test from "node:test";
import assert from "node:assert/strict";
import {listSupabaseReadyAutomaticLibraryDrafts,airtableShapedProductionRequestFromSupabase} from "./supabase-pipeline-reads.mjs";
import {preparedLibraryDraftPriority} from "./ready-production-delivery.mjs";
import {autonomousLibraryRecoveryEvidence} from "./autonomous-produce.mjs";
import {automaticSelectedDraftAdmission} from "./idea-auto-selected-admission.mjs";

const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture"};
const id="rec12345678901234",ideaId="rec22345678901234",mediaId="rec32345678901234";
const idea={id:ideaId,fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Candidate_Status:"Generated",Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Content_Profile:["rec42345678901234"],Production_Config_Notes:"origin=autonomous\ncited_trend=library\nmedia_asset_ids="+mediaId}};
const fixture={airtable_record_id:id,request_status:"Draft",production_notes:"origin=autonomous cited_trend=library",
 master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",created_at:"2026-12-01T00:00:00Z",
 master_assets:[{media_asset_record_id:mediaId,media_kind:"photo",google_drive_file_id:"fixture"}],
 output_plan:{production_request_record_id:id,source_asset_count:1,photo_count_kind:"single-photo",items:[{}]},
 variant_manifest:{blob:"x".repeat(200000)},production_job:{blob:"x".repeat(100000)},
 publish_status:{Active:true,Studio_Master_Asset_Count:1},idea_candidates:{airtable_record_id:ideaId,production_mode:"automatic",production_source:"idea"}};

test("ready library discovery excludes two unused large typed blobs, preserves positive gates and exact selector",async t=>{
 let calls=0,wireBytes=0;
 t.mock.method(globalThis,"fetch",async url=>{
  calls++;
  const u=new URL(url);assert.equal(u.pathname,"/rest/v1/production_requests");
  assert.equal(u.searchParams.get("limit"),"100");
  assert.equal(u.searchParams.get("master_asset_status"),"eq.Ready");
  assert.equal(u.searchParams.get("output_plan_status"),"eq.Ready");
  assert.equal(u.searchParams.get("order"),"created_at.asc.nullslast");
  const select=u.searchParams.get("select");
  assert.ok(select.includes("idea_candidates!inner(airtable_record_id,production_mode,production_source)"));
  const fields=select.split(",");
  for(const col of ["master_assets","output_plan","publish_status","variant_status","production_notes"])assert.ok(fields.includes(col));
  for(const col of ["variant_manifest","production_job"])assert.ok(!fields.includes(col));
  const projected={...fixture};delete projected.variant_manifest;delete projected.production_job;
  const body=JSON.stringify([projected]);wireBytes=Buffer.byteLength(body);return new Response(body);
 });
 const [lean]=await listSupabaseReadyAutomaticLibraryDrafts(env,{limit:120});
 assert.equal(calls,1);
 const full=airtableShapedProductionRequestFromSupabase(fixture);
 for(const [key,value] of Object.entries(full.fields))if(!["Studio_Variant_Manifest_JSON","Studio_Production_Job_JSON"].includes(key))assert.deepEqual(lean.fields[key],value,key);
 assert.ok(preparedLibraryDraftPriority(lean,ideaId,Date.parse("2026-12-19T00:00:00Z")));
 assert.deepEqual(autonomousLibraryRecoveryEvidence(idea,lean),autonomousLibraryRecoveryEvidence(idea,full));
 assert.ok(autonomousLibraryRecoveryEvidence(idea,lean));
 assert.equal(automaticSelectedDraftAdmission(idea,lean),null);
 assert.ok(Buffer.byteLength(JSON.stringify([fixture]))-wireBytes>=300000);
});
test("idle selector has one bounded read and no hydration; unconfigured source has no request",async t=>{
 let calls=0;t.mock.method(globalThis,"fetch",async()=>{calls++;return new Response("[]");});
 assert.deepEqual(await listSupabaseReadyAutomaticLibraryDrafts(env),[]);
 assert.equal(calls,1);
 assert.equal(await listSupabaseReadyAutomaticLibraryDrafts({}),null);assert.equal(calls,1);
});
