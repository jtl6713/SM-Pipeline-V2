import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {classifyArtifactLifecycle,runArtifactLifecycleCensus,shouldRunArtifactLifecycleCensus,runPrivateFrameEvidenceCensus,runHistoricalDerivativeReconciliation,runRenderHousekeepingEvidence,runSharedPreviewEvidenceCensus} from "./quality-artifact-lifecycle.mjs";
const row={id:"fixture",google_drive_file_id:"derivative",file_size_bytes:123,active:true,do_not_use:false,
  created_at:"2026-11-29T12:00:00Z",metadata:{studio_transfer_id:"ITEM4-VARIANT-fixture",
  artifact_lifecycle_v1:{schema_version:1,producer:"item4.platform_variant",artifact_class:"shared_derivative",
  retention_state:"protected_pending_dependency_verification",provider:"google_drive",provider_file_id:"derivative",
  transfer_id:"ITEM4-VARIANT-fixture",source_drive_file_id:"original",source_media_asset_id:"original-catalog",
  source_asset_identity:"source-identity",recipe_version:"fill-crop-v2",aspect_ratio:"9:16",
  source_sha256:"a".repeat(64),output_sha256:"b".repeat(64),watermark_sha256:"c".repeat(64),output_bytes:123}}};
test("even complete shared derivative provenance is protected",()=>{
  assert.equal(classifyArtifactLifecycle(row),"shared_derivative_protected");
  assert.equal(classifyArtifactLifecycle({...row,file_size_bytes:999}),"incomplete_provenance_protected");
  assert.equal(classifyArtifactLifecycle({...row,google_drive_file_id:"original"}),"incomplete_provenance_protected");
  assert.equal(classifyArtifactLifecycle({...row,do_not_use:true}),"hold_or_inactive_protected");
  assert.equal(classifyArtifactLifecycle({...row,metadata:{}}),"legacy_unknown_protected");
});
test("one bounded GET-only sample reports protected bytes and never deletes",async()=>{
  let calls=0;
  const receipt=await runArtifactLifecycleCensus({now:Date.parse("2026-11-30T12:00:00Z"),
    read:async path=>{calls++;assert.match(path,/^media_assets\?/);assert.match(path,/limit=24$/);return [row];}});
  assert.equal(calls,1);
  assert.equal(receipt.status,"checked");
  assert.equal(receipt.protected,1);
  assert.equal(receipt.recorded_bytes,123);
  assert.equal(receipt.oldest_sample_age_hours,24);
  assert.equal(receipt.deleted,0);
  assert.equal(receipt.deletion_authority,false);
  assert.equal(receipt.provider_inventory_verified,false);
});
test("missing provider or duplicate response never establishes clearance",async()=>{
  for(const read of [async()=>{throw Error("unavailable")},async()=>[row,row],async()=>Array(25).fill(row)]) {
    const result=await runArtifactLifecycleCensus({read});
    assert.equal(result.status,"unavailable");
    assert.equal(result.candidates,0);
    assert.equal(result.deleted,0);
  }
});
test("schedule bounded and separate from handoff scan",()=>{
  const base={cron:"* * * * *",source:"supabase",configured:true};
  const ticks=Array.from({length:60},(_,minute)=>minute).filter(minute=>shouldRunArtifactLifecycleCensus({...base,minute}));
  assert.deepEqual(ticks,[11,26,41,56]);
  assert.equal(shouldRunArtifactLifecycleCensus({...base,minute:11,disabled:true}),false);
  assert.equal(shouldRunArtifactLifecycleCensus({...base,minute:11,source:"airtable"}),false);
});
test("Worker wires only GET reader and no delete adapter",async()=>{
  const s=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  assert.match(s,/ctx\.waitUntil\(runArtifactLifecycleCensus\(\{\s*read:path=>adminHoldSupabaseRest\(env,path\)/);
});

test("private A3 evidence is sampled without triggering classification or deletion",async()=>{
  const stamp="2026-12-01T05:00:00Z";
  const base={id:"video",mime_type:"video/mp4",updated_at:stamp,metadata:{classification_status:"Classified"}};
  const receipt={schema_version:1,producer:"frame-extractor.inline",artifact_class:"in_memory_a3_samples",
    source_drive_file_id:"source",extractor_deployment_commit:"695627e66c84472c9af2010d0f27a717f9ab69cf",frame_sha256:["a".repeat(64)],frame_timestamps_seconds:[1]};
  const out=await runPrivateFrameEvidenceCensus({now:Date.parse(stamp),read:async path=>{
    assert.match(path,/^media_assets\?/);assert.match(path,/limit=24$/);
    return [{...base,metadata:{...base.metadata,a3_frame_provenance_v1:receipt}},{...base,id:"legacy"}];
  }});
  assert.equal(out.status,"private_receipt_observed");assert.equal(out.exact_private_receipts,1);
  assert.equal(out.missing_or_invalid_receipts,1);assert.equal(out.classification_submitted,0);assert.equal(out.deletion_authority,false);
  const absent=await runPrivateFrameEvidenceCensus({read:async()=>[base]});
  assert.equal(absent.status,"private_receipt_not_observed_in_sample");
  assert.equal((await runPrivateFrameEvidenceCensus({read:async()=>[base,base]})).status,"unavailable");
});

test("historical derivative census preserves all rows even with exact provenance",async()=>{
  const out=await runHistoricalDerivativeReconciliation({read:async p=>{assert.match(p,/order=created_at.asc.nullslast,id.asc&limit=24$/);return [row,{...row,id:"legacy",metadata:{studio_transfer_id:"ITEM4-VARIANT-legacy"}}];}});
  assert.equal(out.status,"reviewed_protected");assert.equal(out.protected,2);assert.equal(out.missing_lifecycle,1);assert.equal(out.catalog_mutations,0);
});
test("renderer QA detects missing capability and configuration; accepts only bounded aggregate release evidence",async()=>{
  const base={ok:true,service:"SM Pipeline V2 Remotion Render Server",cleanup:{artifactLifecycleV1:true}};
  assert.equal((await runRenderHousekeepingEvidence({readHealth:async()=>base})).status,"private_temp_capability_missing");
  base.cleanup.privateRenderTempV1=true;
  assert.equal((await runRenderHousekeepingEvidence({readHealth:async()=>base})).status,"private_temp_configuration_blocked");
  base.cleanup.privateRenderTempEnabled=true;base.cleanup.cleanupAuthorizationConfigured=true;
  assert.equal((await runRenderHousekeepingEvidence({readHealth:async()=>base})).status,"awaiting_verified_sweep");
  base.cleanup.sweepIntervalMs=3600000;
  base.cleanup.lastSweep={sweptAt:new Date().toISOString(),privateTempRelease:{scope:"authenticated_private_subprocess_temp",examined:1,released:1,blocked:0,files_removed:2,bytes_removed:7,reasons:{private_temp_released:1}}};
  const out=await runRenderHousekeepingEvidence({readHealth:async()=>base});
  assert.equal(out.status,"private_temp_sweep_verified");assert.equal(out.bytes_removed,7);assert.equal(out.deletion_authority,false);
  base.cleanup.lastSweep.privateTempRelease.examined=5;
  const invalid=await runRenderHousekeepingEvidence({readHealth:async()=>base});
  assert.equal(invalid.status,"unavailable");assert.equal(invalid.bytes_removed,0);
});

test("QA cannot certify autonomous cleanup from empty, stale or replayed sweeps",async()=>{
  const now=Date.parse("2026-12-01T12:00:00Z");
  const cleanup={artifactLifecycleV1:true,privateRenderTempV1:true,privateRenderTempEnabled:true,cleanupAuthorizationConfigured:true,sweepIntervalMs:3600000,
    lastSweep:{sweptAt:new Date(now).toISOString(),privateTempRelease:{scope:"authenticated_private_subprocess_temp",examined:0,released:0,blocked:0,files_removed:0,bytes_removed:0,reasons:{}}}};
  const run=()=>runRenderHousekeepingEvidence({now,readHealth:async()=>({ok:true,service:"SM Pipeline V2 Remotion Render Server",cleanup})});
  let out=await run();assert.equal(out.status,"private_temp_idle_no_release_evidence");assert.equal(out.physical_cleanup_verified,false);
  Object.assign(cleanup.lastSweep.privateTempRelease,{examined:1,released:1,reasons:{private_temp_already_cleaned:1}});
  out=await run();assert.equal(out.status,"private_temp_no_physical_cleanup_evidence");assert.equal(out.physical_cleanup_verified,false);
  Object.assign(cleanup.lastSweep.privateTempRelease,{files_removed:1,bytes_removed:42,reasons:{private_temp_released:1}});
  out=await run();assert.equal(out.physical_cleanup_verified,true);
  cleanup.lastSweep.sweptAt=new Date(now-3*3600000).toISOString();
  out=await run();assert.equal(out.status,"private_temp_sweep_stale");assert.equal(out.physical_cleanup_verified,false);
  cleanup.lastSweep.sweptAt=new Date(now+3600000).toISOString();
  assert.equal((await run()).status,"unavailable");
});


test("shared preview census separates valid provenance from legacy and conflicting aliases",async()=>{
  const key="studio/previews/item4/recRequest/ITEM4-VARIANT-test.jpg";
  const payload={preview_status:"Ready",preview_r2_key:key,preview_url:"https://media.chicagoshining.com/"+key,
    transfer_id:"ITEM4-VARIANT-test",production_request_record_id:"recRequest",drive_file_id:"drive1"};
  const lifecycle={schema_version:1,producer:"item4.preview",artifact_class:"shared_derivative",
    retention_state:"protected_pending_dependency_verification",provider:"r2",provider_key:key,
    transfer_id:payload.transfer_id,production_request_record_id:payload.production_request_record_id,
    source_drive_file_id:"drive1",output_sha256:"a".repeat(64),output_bytes:123,content_type:"image/jpeg",
    upload_receipt_verified:true,provider_bytes_verified:false};
  const row=(id,p)=>({airtable_record_id:id,status:"Ready",payload:p});
  const rows=[row("rec1",{...payload,preview_artifact_lifecycle_v1:lifecycle}),
    row("rec2",{...payload,preview_artifact_lifecycle_v1:{...lifecycle,output_sha256:"b".repeat(64)}}),
    row("rec3",payload),row("rec4",{...payload,preview_artifact_lifecycle_v1:{...lifecycle,source_drive_file_id:"other"}})];
  let calls=0;
  const result=await runSharedPreviewEvidenceCensus({read:async path=>{calls++;assert.match(path,/^studio_media_transfer_queue\?/);assert.match(path,/limit=24$/);return rows;}});
  assert.equal(calls,1);assert.equal(result.status,"preview_provenance_inconsistent");
  assert.equal(result.valid_receipts,2);assert.equal(result.legacy_missing,1);assert.equal(result.invalid_receipts,1);
  assert.equal(result.distinct_keys,1);assert.equal(result.aliased_rows,4);assert.equal(result.conflicting_keys,1);
  assert.equal(result.protected,4);assert.equal(result.deleted,0);assert.equal(result.deletion_authority,false);
  assert.equal(result.provider_bytes_verified,0);assert.equal(result.consumer_release_verified,0);
  const valid=await runSharedPreviewEvidenceCensus({read:async()=>[rows[0]]});
  assert.equal(valid.status,"preview_provenance_observed");
  const legacy=await runSharedPreviewEvidenceCensus({read:async()=>[rows[2]]});
  assert.equal(legacy.status,"preview_provenance_not_observed");
  for(const invalid of [async()=>[rows[0],rows[0]],async()=>Array(25).fill(rows[0]),async()=>{throw Error("unavailable");}]){
    assert.equal((await runSharedPreviewEvidenceCensus({read:invalid})).status,"unavailable");
  }
});
